package com.smartfinance

import android.Manifest
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.provider.MediaStore
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.util.Base64
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

class NotificationModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val MODULE_NAME = "NotificationModule"
        private const val PICK_PROFILE_IMAGE_REQUEST = 9102
        private const val MAX_AVATAR_DIMENSION_PX = 256

        @Volatile
        private var eventEmitterContext: ReactApplicationContext? = null

        @Volatile
        private var activeJsListeners: Int = 0

        fun sendEvent(eventName: String, params: WritableMap?): Boolean {
            val context = eventEmitterContext
            if (context == null || !context.hasActiveReactInstance() || activeJsListeners <= 0) {
                Log.w(
                    MODULE_NAME,
                    "JS indisponível para emitir '$eventName' (context=${context != null}, active=${context?.hasActiveReactInstance()}, listeners=$activeJsListeners)",
                )
                return false
            }
            return try {
                context
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    ?.emit(eventName, params)
                Log.i(MODULE_NAME, "Evento emitido com sucesso para o JS: $eventName")
                true
            } catch (e: Exception) {
                Log.e(MODULE_NAME, "Falha ao emitir evento $eventName: ${e.message}", e)
                false
            }
        }

        fun sendEventToJS(
            packageName: String,
            title: String,
            text: String,
            postTime: Long,
            queueId: Long = -1L,
            logId: Long = -1L,
        ): Boolean {
            Log.d(MODULE_NAME, "sendEventToJS chamado: pkg=$packageName, queueId=$queueId, logId=$logId")
            val params = Arguments.createMap().apply {
                putString("packageName", packageName)
                putString("title", title)
                putString("text", text)
                putDouble("postTime", postTime.toDouble())
                if (queueId > 0) putDouble("queueId", queueId.toDouble())
                if (logId > 0) putDouble("logId", logId.toDouble())
            }
            return sendEvent("onNotificationReceived", params)
        }
    }

    private var pickerPromise: Promise? = null

    private val activityEventListener = object : BaseActivityEventListener() {
        override fun onActivityResult(
            activity: Activity,
            requestCode: Int,
            resultCode: Int,
            data: Intent?,
        ) {
            if (requestCode != PICK_PROFILE_IMAGE_REQUEST) return

            val promise = pickerPromise
            pickerPromise = null
            if (promise == null) return

            if (resultCode != Activity.RESULT_OK || data?.data == null) {
                promise.resolve(null)
                return
            }

            val imageUri = data.data!!
            Thread {
                try {
                    val dataUri = encodeResizedProfileImage(imageUri)
                    promise.resolve(dataUri)
                } catch (e: Exception) {
                    Log.e(MODULE_NAME, "Erro ao processar foto de perfil: ${e.message}", e)
                    promise.reject("IMAGE_PROCESS_ERROR", e.message ?: "Falha ao processar imagem.")
                }
            }.start()
        }
    }

    init {
        eventEmitterContext = reactContext
        reactContext.addActivityEventListener(activityEventListener)
    }

    override fun invalidate() {
        reactContext.removeActivityEventListener(activityEventListener)
        pickerPromise?.resolve(null)
        pickerPromise = null
        activeJsListeners = 0
        if (eventEmitterContext === reactContext) {
            eventEmitterContext = null
        }
        super.invalidate()
    }

    override fun getName(): String {
        return MODULE_NAME
    }

    @ReactMethod
    fun pickProfileImage(promise: Promise) {
        val currentActivity = reactContext.currentActivity
        if (currentActivity == null) {
            promise.reject("NO_ACTIVITY", "Não foi possível abrir a galeria neste momento.")
            return
        }

        pickerPromise?.resolve(null)
        pickerPromise = promise

        try {
            val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                type = "image/*"
                addCategory(Intent.CATEGORY_OPENABLE)
            }
            val chooser = Intent.createChooser(intent, "Selecionar foto de perfil")
            currentActivity.startActivityForResult(chooser, PICK_PROFILE_IMAGE_REQUEST)
        } catch (e: Exception) {
            pickerPromise = null
            promise.reject("IMAGE_PICKER_ERROR", e.message ?: "Erro ao abrir seletor de imagens.")
        }
    }

    private fun encodeResizedProfileImage(uri: Uri): String {
        val resolver = reactContext.contentResolver

        val boundsOptions = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream, null, boundsOptions)
        } ?: throw IllegalStateException("Não foi possível ler a imagem selecionada.")

        var sampleSize = 1
        val maxOrigSide = max(boundsOptions.outWidth, boundsOptions.outHeight)
        while (maxOrigSide / sampleSize > MAX_AVATAR_DIMENSION_PX * 2) {
            sampleSize *= 2
        }

        val decodeOptions = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        var bitmap = resolver.openInputStream(uri)?.use { stream ->
            BitmapFactory.decodeStream(stream, null, decodeOptions)
        } ?: throw IllegalStateException("Não foi possível decodificar a imagem selecionada.")

        val rotationDegrees = try {
            resolver.openInputStream(uri)?.use { stream ->
                val exif = ExifInterface(stream)
                when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
            } ?: 0f
        } catch (_: Exception) {
            0f
        }

        if (rotationDegrees != 0f) {
            val matrix = Matrix().apply { postRotate(rotationDegrees) }
            val rotated = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
            if (rotated != bitmap) {
                bitmap.recycle()
                bitmap = rotated
            }
        }

        val maxCurrentSide = max(bitmap.width, bitmap.height)
        if (maxCurrentSide > MAX_AVATAR_DIMENSION_PX && maxCurrentSide > 0) {
            val scale = MAX_AVATAR_DIMENSION_PX.toFloat() / maxCurrentSide.toFloat()
            val targetW = max(1, (bitmap.width * scale).roundToInt())
            val targetH = max(1, (bitmap.height * scale).roundToInt())
            val scaled = Bitmap.createScaledBitmap(bitmap, targetW, targetH, true)
            if (scaled != bitmap) {
                bitmap.recycle()
                bitmap = scaled
            }
        }

        val outputStream = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, 76, outputStream)
        bitmap.recycle()

        val base64 = Base64.encodeToString(outputStream.toByteArray(), Base64.NO_WRAP)
        return "data:image/jpeg;base64,$base64"
    }

    private fun hasNotificationListenerAccess(): Boolean {
        val packageName = reactContext.packageName
        val enabledByCompat = try {
            NotificationManagerCompat.getEnabledListenerPackages(reactContext).contains(packageName)
        } catch (_: Exception) {
            false
        }
        val enabledBySecure = try {
            val flat = Settings.Secure.getString(reactContext.contentResolver, "enabled_notification_listeners")
            flat?.contains(packageName) == true
        } catch (_: Exception) {
            false
        }
        return enabledByCompat || enabledBySecure
    }

    private fun hasPostNotificationsPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(reactContext, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            NotificationManagerCompat.from(reactContext).areNotificationsEnabled()
        }
    }

    private fun isIgnoringBatteryOptimizations(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
        return try {
            val pm = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
            pm?.isIgnoringBatteryOptimizations(reactContext.packageName) ?: false
        } catch (_: Exception) {
            false
        }
    }

    @ReactMethod
    fun isNotificationPermissionGranted(promise: Promise) {
        try {
            promise.resolve(hasNotificationListenerAccess())
        } catch (e: Exception) {
            promise.reject("PERMISSION_ERROR", e.message)
        }
    }

    @ReactMethod
    fun requestNotificationPermission() {
        try {
            val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(intent)
        } catch (e: Exception) {
            Log.w(MODULE_NAME, "Fallback ao abrir configurações gerais: ${e.message}")
            try {
                val fallbackIntent = Intent(Settings.ACTION_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactContext.startActivity(fallbackIntent)
            } catch (_: Exception) {
            }
        }
    }

    @ReactMethod
    fun getListenerStatus(promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val packages = NotificationService.loadActivePackages(reactContext)
            val packagesArr = Arguments.createArray().apply {
                packages.sorted().forEach { pushString(it) }
            }
            val status = Arguments.createMap().apply {
                putBoolean("permissionGranted", hasNotificationListenerAccess())
                putBoolean("serviceConnected", NotificationService.isConnected)
                putDouble("lastConnectedAt", NotificationService.lastConnectedAt.toDouble())
                putDouble("lastNotificationAt", NotificationService.lastNotificationAt.toDouble())
                putBoolean("postNotificationsGranted", hasPostNotificationsPermission())
                putBoolean("ignoringBatteryOptimizations", isIgnoringBatteryOptimizations())
                putArray("activePackages", packagesArr)
                putInt("pendingQueueCount", db.getPendingNotificationsCount())
                putInt("androidSdkInt", Build.VERSION.SDK_INT)
                putString("deviceManufacturer", Build.MANUFACTURER ?: "")
                putString("deviceModel", Build.MODEL ?: "")
            }
            promise.resolve(status)
        } catch (e: Exception) {
            promise.reject("LISTENER_STATUS_ERROR", e.message)
        }
    }

    @ReactMethod
    fun requestServiceRebind(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                NotificationListenerService.requestRebind(
                    ComponentName(reactContext, NotificationService::class.java),
                )
            }
            promise.resolve(true)
        } catch (e: Exception) {
            Log.w(MODULE_NAME, "Erro ao solicitar requestRebind: ${e.message}", e)
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun openAppSettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:${reactContext.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("APP_SETTINGS_ERROR", e.message)
        }
    }

    @ReactMethod
    fun openBatteryOptimizationSettings(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactContext.startActivity(intent)
                promise.resolve(true)
                return
            }
            openAppSettings(promise)
        } catch (_: Exception) {
            openAppSettings(promise)
        }
    }

    @ReactMethod
    fun getStoredTransactions(userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val transactions = db.getTransactionsForUser(userId)
            promise.resolve(transactions)
        } catch (e: Exception) {
            promise.reject("DB_READ_ERROR", e.message)
        }
    }

    @ReactMethod
    fun saveManualTransaction(txMap: ReadableMap, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val timestamp = if (txMap.hasKey("timestamp")) txMap.getDouble("timestamp").toLong() else System.currentTimeMillis()
            val timeFormat = SimpleDateFormat("HH:mm", Locale.getDefault())
            val dateFormat = SimpleDateFormat("dd 'de' MMMM 'de' yyyy", Locale.getDefault())
            val dateObj = Date(timestamp)
            val userId = if (txMap.hasKey("userId")) txMap.getString("userId") else null

            val accountId = if (txMap.hasKey("accountId") && !txMap.isNull("accountId")) {
                txMap.getString("accountId")
            } else if (txMap.hasKey("account_id") && !txMap.isNull("account_id")) {
                txMap.getString("account_id")
            } else null

            val paymentMethod = if (txMap.hasKey("paymentMethod") && !txMap.isNull("paymentMethod")) {
                txMap.getString("paymentMethod") ?: "PIX"
            } else if (txMap.hasKey("payment_method") && !txMap.isNull("payment_method")) {
                txMap.getString("payment_method") ?: "PIX"
            } else "PIX"

            val installmentGroupId = if (txMap.hasKey("installmentGroupId") && !txMap.isNull("installmentGroupId")) {
                txMap.getString("installmentGroupId")
            } else if (txMap.hasKey("installment_group_id") && !txMap.isNull("installment_group_id")) {
                txMap.getString("installment_group_id")
            } else null

            val installmentNumber = if (txMap.hasKey("installmentNumber") && !txMap.isNull("installmentNumber")) {
                txMap.getDouble("installmentNumber").toInt()
            } else if (txMap.hasKey("installment_number") && !txMap.isNull("installment_number")) {
                txMap.getDouble("installment_number").toInt()
            } else null

            val installmentTotal = if (txMap.hasKey("installmentTotal") && !txMap.isNull("installmentTotal")) {
                txMap.getDouble("installmentTotal").toInt()
            } else if (txMap.hasKey("installment_total") && !txMap.isNull("installment_total")) {
                txMap.getDouble("installment_total").toInt()
            } else null

            val installmentTotalAmount = if (txMap.hasKey("installmentTotalAmount") && !txMap.isNull("installmentTotalAmount")) {
                txMap.getDouble("installmentTotalAmount")
            } else if (txMap.hasKey("installment_total_amount") && !txMap.isNull("installment_total_amount")) {
                txMap.getDouble("installment_total_amount")
            } else null

            val isBusiness = if (txMap.hasKey("isBusiness") && !txMap.isNull("isBusiness")) {
                txMap.getBoolean("isBusiness")
            } else if (txMap.hasKey("is_business") && !txMap.isNull("is_business")) {
                txMap.getBoolean("is_business")
            } else false

            val success = db.insertTransaction(
                id = txMap.getString("id") ?: UUID.randomUUID().toString(),
                userId = userId,
                title = txMap.getString("title") ?: "Lançamento",
                amount = txMap.getDouble("amount"),
                type = txMap.getString("type") ?: "EXPENSE",
                category = txMap.getString("category") ?: "others",
                bankName = txMap.getString("bankName") ?: "Manual",
                note = if (txMap.hasKey("note")) txMap.getString("note") else "",
                timestamp = timestamp,
                timeFormatted = timeFormat.format(dateObj),
                dateFormatted = dateFormat.format(dateObj),
                accountId = accountId,
                paymentMethod = paymentMethod,
                installmentGroupId = installmentGroupId,
                installmentNumber = installmentNumber,
                installmentTotal = installmentTotal,
                installmentTotalAmount = installmentTotalAmount,
                isBusiness = isBusiness,
            )
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("DB_WRITE_ERROR", e.message)
        }
    }

    @ReactMethod
    fun markTransactionsSynced(ids: ReadableArray, userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val success = db.markTransactionsSynced(ids, userId)
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("DB_SYNC_MARK_ERROR", e.message)
        }
    }

    @ReactMethod
    fun getDatabaseHealth(userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            promise.resolve(db.getDatabaseHealth(userId))
        } catch (e: Exception) {
            promise.reject("DB_HEALTH_ERROR", e.message)
        }
    }

    @ReactMethod
    fun deleteTransaction(id: String, userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val success = db.deleteTransaction(id, userId)
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("DB_DELETE_ERROR", e.message)
        }
    }

    @ReactMethod
    fun deleteInstallmentGroup(groupId: String, userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val success = db.deleteInstallmentGroup(groupId, userId)
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("DB_DELETE_GROUP_ERROR", e.message)
        }
    }

    @ReactMethod
    fun getStoredBudgets(userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val budgets = db.getBudgetsForUser(userId)
            promise.resolve(budgets)
        } catch (e: Exception) {
            promise.reject("BUDGET_READ_ERROR", e.message)
        }
    }

    @ReactMethod
    fun saveCategoryBudget(categoryId: String, limitAmount: Double, userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val success = db.saveBudget(userId, categoryId, limitAmount)
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("BUDGET_WRITE_ERROR", e.message)
        }
    }

    // --- ACCOUNTS (CARTEIRAS) ---
    @ReactMethod
    fun getStoredAccounts(userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val accounts = db.getAccountsForUser(userId)
            promise.resolve(accounts)
        } catch (e: Exception) {
            promise.reject("ACCOUNTS_READ_ERROR", e.message)
        }
    }

    @ReactMethod
    fun saveAccount(accountMap: ReadableMap, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val id = if (accountMap.hasKey("id")) accountMap.getString("id") ?: UUID.randomUUID().toString() else UUID.randomUUID().toString()
            val userId = if (accountMap.hasKey("userId")) {
                accountMap.getString("userId")
            } else if (accountMap.hasKey("user_id")) {
                accountMap.getString("user_id")
            } else null

            val name = if (accountMap.hasKey("name")) accountMap.getString("name") ?: "Nova Conta" else "Nova Conta"
            val type = if (accountMap.hasKey("type")) accountMap.getString("type") ?: "CHECKING" else "CHECKING"
            val color = if (accountMap.hasKey("color")) accountMap.getString("color") else "#10B981"
            val icon = if (accountMap.hasKey("icon")) accountMap.getString("icon") else "wallet"
            val initialBalance = if (accountMap.hasKey("initialBalance")) {
                accountMap.getDouble("initialBalance")
            } else if (accountMap.hasKey("initial_balance")) {
                accountMap.getDouble("initial_balance")
            } else 0.0

            val isActive = if (accountMap.hasKey("isActive")) {
                accountMap.getBoolean("isActive")
            } else if (accountMap.hasKey("is_active")) {
                accountMap.getBoolean("is_active")
            } else true

            val success = db.insertAccount(
                id = id,
                userId = userId,
                name = name,
                type = type,
                color = color,
                icon = icon,
                initialBalance = initialBalance,
                isActive = isActive
            )
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("ACCOUNT_SAVE_ERROR", e.message)
        }
    }

    @ReactMethod
    fun updateAccount(accountMap: ReadableMap, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val id = accountMap.getString("id") ?: return promise.reject("INVALID_ID", "ID da conta obrigatório.")
            val userId = if (accountMap.hasKey("userId")) {
                accountMap.getString("userId")
            } else if (accountMap.hasKey("user_id")) {
                accountMap.getString("user_id")
            } else null

            val name = if (accountMap.hasKey("name")) accountMap.getString("name") ?: "Conta" else "Conta"
            val type = if (accountMap.hasKey("type")) accountMap.getString("type") ?: "CHECKING" else "CHECKING"
            val color = if (accountMap.hasKey("color")) accountMap.getString("color") else "#10B981"
            val icon = if (accountMap.hasKey("icon")) accountMap.getString("icon") else "wallet"
            val initialBalance = if (accountMap.hasKey("initialBalance")) {
                accountMap.getDouble("initialBalance")
            } else if (accountMap.hasKey("initial_balance")) {
                accountMap.getDouble("initial_balance")
            } else 0.0

            val isActive = if (accountMap.hasKey("isActive")) {
                accountMap.getBoolean("isActive")
            } else if (accountMap.hasKey("is_active")) {
                accountMap.getBoolean("is_active")
            } else true

            val success = db.updateAccount(
                id = id,
                userId = userId,
                name = name,
                type = type,
                color = color,
                icon = icon,
                initialBalance = initialBalance,
                isActive = isActive
            )
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("ACCOUNT_UPDATE_ERROR", e.message)
        }
    }

    @ReactMethod
    fun deleteAccount(id: String, userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val success = db.deleteAccount(id, userId)
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("ACCOUNT_DELETE_ERROR", e.message)
        }
    }

    @ReactMethod
    fun markAccountsSynced(ids: ReadableArray, userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val success = db.markAccountsSynced(ids, userId)
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("ACCOUNTS_SYNC_MARK_ERROR", e.message)
        }
    }

    // --- MONITORED BANKS ---
    @ReactMethod
    fun updateMonitoredPackages(packages: ReadableArray, promise: Promise) {
        try {
            val newSet = mutableSetOf<String>()
            for (i in 0 until packages.size()) {
                val pkg = packages.getString(i)
                if (!pkg.isNullOrBlank()) {
                    newSet.add(pkg.trim())
                }
            }
            NotificationService.saveActivePackages(reactContext, newSet)
            Log.i(MODULE_NAME, "updateMonitoredPackages atualizado e persistido. Total: ${newSet.size} -> $newSet")
            promise.resolve(true)
        } catch (e: Exception) {
            Log.e(MODULE_NAME, "Erro ao atualizar pacotes monitorados: ${e.message}", e)
            promise.reject("UPDATE_PACKAGES_ERROR", e.message)
        }
    }

    @ReactMethod
    fun getActiveMonitoredPackages(promise: Promise) {
        try {
            val array = Arguments.createArray()
            NotificationService.loadActivePackages(reactContext).forEach {
                array.pushString(it)
            }
            promise.resolve(array)
        } catch (e: Exception) {
            promise.reject("GET_PACKAGES_ERROR", e.message)
        }
    }

    // --- PENDING QUEUE & DIAGNOSTIC LOGS ---
    @ReactMethod
    fun getPendingNotifications(promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            promise.resolve(db.getPendingNotifications(50))
        } catch (e: Exception) {
            promise.reject("QUEUE_READ_ERROR", e.message)
        }
    }

    @ReactMethod
    fun markPendingNotificationsProcessed(ids: ReadableArray, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            promise.resolve(db.markPendingNotificationsProcessed(ids))
        } catch (e: Exception) {
            promise.reject("QUEUE_ACK_ERROR", e.message)
        }
    }

    @ReactMethod
    fun getNotificationLogs(limit: Int, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            promise.resolve(db.getNotificationLogs(limit))
        } catch (e: Exception) {
            promise.reject("LOGS_READ_ERROR", e.message)
        }
    }

    @ReactMethod
    fun updateNotificationLogStatus(
        logId: Double,
        status: String,
        reason: String?,
        parsedSummary: String?,
        promise: Promise,
    ) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            promise.resolve(db.updateNotificationLog(logId.toLong(), status, reason, parsedSummary))
        } catch (e: Exception) {
            promise.reject("LOGS_UPDATE_ERROR", e.message)
        }
    }

    @ReactMethod
    fun clearNotificationLogs(promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            promise.resolve(db.clearNotificationLogs())
        } catch (e: Exception) {
            promise.reject("LOGS_CLEAR_ERROR", e.message)
        }
    }

    @ReactMethod
    fun simulateBankNotification(packageName: String, title: String, text: String, promise: Promise) {
        try {
            val cleanPkg = packageName.trim().ifBlank { "com.nu.production" }
            val (logId, queueId) = NotificationService.processIncomingNotification(
                context = reactContext,
                originalPackageName = cleanPkg,
                rawTitle = title,
                rawText = text,
                postTime = System.currentTimeMillis(),
                tag = null,
                notificationKey = "sim-${System.currentTimeMillis()}",
                isSimulated = true,
            )
            val result = Arguments.createMap().apply {
                putDouble("logId", logId.toDouble())
                if (queueId != null && queueId > 0) {
                    putDouble("queueId", queueId.toDouble())
                    putBoolean("queued", true)
                } else {
                    putBoolean("queued", false)
                }
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("SIMULATE_NOTIFICATION_ERROR", e.message)
        }
    }

    @ReactMethod
    fun getUnsyncedTransactions(userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            promise.resolve(db.getUnsyncedTransactionsForUser(userId))
        } catch (e: Exception) {
            promise.reject("UNSYNCED_READ_ERROR", e.message)
        }
    }

    @ReactMethod
    fun getMonitoredBanks(userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val banks = db.getMonitoredBanks(userId)
            promise.resolve(banks)
        } catch (e: Exception) {
            promise.reject("BANKS_READ_ERROR", e.message)
        }
    }

    @ReactMethod
    fun setBankEnabled(bankId: String, isEnabled: Boolean, userId: String?, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val success = db.setBankEnabled(userId, bankId, isEnabled)
            promise.resolve(success)
        } catch (e: Exception) {
            promise.reject("BANKS_WRITE_ERROR", e.message)
        }
    }

    // --- CSV EXPORT TO DOWNLOADS ---
    @ReactMethod
    fun saveCsvToDownloads(fileName: String, csvContent: String, promise: Promise) {
        try {
            val resolver = reactContext.contentResolver
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val contentValues = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
                    put(MediaStore.MediaColumns.MIME_TYPE, "text/csv")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/SmartFinance")
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, contentValues)
                if (uri != null) {
                    resolver.openOutputStream(uri)?.use { os ->
                        os.write(csvContent.toByteArray(Charsets.UTF_8))
                    }
                    promise.resolve("Downloads/SmartFinance/$fileName")
                } else {
                    promise.reject("SAVE_FAILED", "Não foi possível criar o arquivo em Downloads.")
                }
            } else {
                val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                val targetDir = File(downloadsDir, "SmartFinance")
                if (!targetDir.exists()) {
                    targetDir.mkdirs()
                }
                val file = File(targetDir, fileName)
                FileOutputStream(file).use { fos ->
                    fos.write(csvContent.toByteArray(Charsets.UTF_8))
                }
                promise.resolve("Downloads/SmartFinance/$fileName")
            }
        } catch (e: Exception) {
            promise.reject("EXPORT_ERROR", e.message)
        }
    }

    // --- AUTH METHODS ---
    @ReactMethod
    fun registerUser(name: String, email: String, password: String, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val id = UUID.randomUUID().toString()
            val success = db.registerUser(id, name, email, password)
            if (success) {
                val user = db.getActiveUser()
                promise.resolve(user)
            } else {
                promise.reject("REGISTER_FAILED", "Este e-mail já está cadastrado no aplicativo.")
            }
        } catch (e: Exception) {
            promise.reject("REGISTER_ERROR", e.message)
        }
    }

    @ReactMethod
    fun loginUser(email: String, password: String, promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val user = db.loginUser(email, password)
            if (user != null) {
                promise.resolve(user)
            } else {
                promise.reject("AUTH_FAILED", "E-mail ou senha incorretos.")
            }
        } catch (e: Exception) {
            promise.reject("LOGIN_ERROR", e.message)
        }
    }

    @ReactMethod
    fun getActiveUser(promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            val user = db.getActiveUser()
            promise.resolve(user)
        } catch (e: Exception) {
            promise.reject("SESSION_ERROR", e.message)
        }
    }

    @ReactMethod
    fun logoutUser(promise: Promise) {
        try {
            val db = AppDatabaseHelper.getInstance(reactContext)
            db.clearSession()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("LOGOUT_ERROR", e.message)
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channelId = "syncpay_captured_channel"
            val channelName = "Transações Capturadas"
            val channelDescription = "Notificações de confirmação de transações capturadas pelo SyncPay"
            val importance = NotificationManager.IMPORTANCE_HIGH
            val channel = NotificationChannel(channelId, channelName, importance).apply {
                description = channelDescription
                enableVibration(true)
            }
            val notificationManager = reactContext.getSystemService(NotificationManager::class.java)
            notificationManager?.createNotificationChannel(channel)
        }
    }

    @ReactMethod
    fun postLocalNotification(title: String, message: String, promise: Promise) {
        try {
            if (!hasPostNotificationsPermission()) {
                Log.w(MODULE_NAME, "Permissão POST_NOTIFICATIONS ausente; notificação local ignorada.")
                promise.resolve(false)
                return
            }

            createNotificationChannel()

            val intent = Intent(reactContext, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pendingIntentFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            val pendingIntent = PendingIntent.getActivity(reactContext, 0, intent, pendingIntentFlags)

            val channelId = "syncpay_captured_channel"
            val builder = NotificationCompat.Builder(reactContext, channelId)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(message)
                .setStyle(NotificationCompat.BigTextStyle().bigText(message))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)

            val notificationManager = NotificationManagerCompat.from(reactContext)
            val notificationId = (System.currentTimeMillis() % 100000).toInt()
            notificationManager.notify(notificationId, builder.build())

            promise.resolve(true)
        } catch (e: Exception) {
            Log.e(MODULE_NAME, "Erro ao disparar notificação local: ${e.message}", e)
            promise.reject("NOTIFICATION_POST_ERROR", e.message)
        }
    }

    @ReactMethod
    fun areNotificationsEnabled(promise: Promise) {
        try {
            promise.resolve(hasPostNotificationsPermission())
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun addListener(eventName: String?) {
        activeJsListeners += 1
    }

    @ReactMethod
    fun removeListeners(count: Int?) {
        val dec = count ?: 1
        activeJsListeners = (activeJsListeners - dec).coerceAtLeast(0)
    }
}
