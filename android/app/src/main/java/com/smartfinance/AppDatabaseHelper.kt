package com.smartfinance

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

data class BankDefinition(
    val id: String,
    val name: String,
    val packageName: String,
    val color: String,
)

class AppDatabaseHelper(context: Context) :
    SQLiteOpenHelper(context.applicationContext, DATABASE_NAME, null, DATABASE_VERSION) {

    companion object {
        private const val DATABASE_NAME = "syncpay_local.db"
        private const val DATABASE_VERSION = 5

        private const val TABLE_USERS = "users"
        private const val TABLE_ACCOUNTS = "accounts"
        private const val TABLE_CATEGORIES = "categories"
        private const val TABLE_TRANSACTIONS = "transactions"
        private const val TABLE_BUDGETS = "budgets"
        private const val TABLE_MONITORED_BANKS = "monitored_banks"
        private const val TABLE_PENDING_NOTIFICATIONS = "pending_notifications"
        private const val TABLE_NOTIFICATION_LOGS = "notification_logs"

        private const val MAX_NOTIFICATION_LOGS = 100
        private const val BANK_DESCRIPTION_PREFIX = "[bank="

        private val DEFAULT_BANKS = listOf(
            BankDefinition("nubank", "Nubank", "com.nu.production", "#820AD1"),
            BankDefinition("picpay", "PicPay", "com.picpay", "#11C76F"),
            BankDefinition("inter", "Banco Inter", "br.com.intermedium", "#FF7A00"),
            BankDefinition("itau", "Itaú", "com.itau", "#EC7000"),
            BankDefinition("bb", "Banco do Brasil", "br.com.bb.android", "#F8D117"),
            BankDefinition("santander", "Santander", "br.com.santander.usuario", "#CC0000"),
            BankDefinition("bradesco", "Bradesco", "com.bradesco", "#CC092F"),
            BankDefinition("caixa", "Caixa", "br.com.gabba.Caixa", "#0066B3"),
            BankDefinition("c6", "C6 Bank", "com.c6bank.app", "#242424"),
            BankDefinition("mercadopago", "Mercado Pago", "com.mercadopago.wallet", "#009EE3"),
            BankDefinition("pagbank", "PagBank", "br.com.uol.ps.myaccount", "#00A868"),
            BankDefinition("google_wallet", "Google Wallet", "com.google.android.apps.walletnfcrel", "#4285F4"),
            BankDefinition("samsung_wallet", "Samsung Wallet", "com.samsung.android.spay", "#1428A0"),
        )

        @Volatile
        private var instance: AppDatabaseHelper? = null

        fun getInstance(context: Context): AppDatabaseHelper {
            return instance ?: synchronized(this) {
                instance ?: AppDatabaseHelper(context.applicationContext).also { instance = it }
            }
        }

        private fun currentIsoTimestamp(): String {
            val formatter = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            formatter.timeZone = TimeZone.getTimeZone("UTC")
            return formatter.format(Date())
        }
    }

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.enableWriteAheadLogging()
    }

    override fun onCreate(db: SQLiteDatabase) {
        createSchema(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 5) {
            createSchema(db)
            addColumnIfMissing(db, TABLE_TRANSACTIONS, "installment_group_id", "TEXT")
            addColumnIfMissing(db, TABLE_TRANSACTIONS, "installment_number", "INTEGER")
            addColumnIfMissing(db, TABLE_TRANSACTIONS, "installment_total", "INTEGER")
            addColumnIfMissing(db, TABLE_TRANSACTIONS, "installment_total_amount", "REAL")
        }
    }

    private fun addColumnIfMissing(db: SQLiteDatabase, table: String, column: String, definition: String) {
        val existing = mutableSetOf<String>()
        db.rawQuery("PRAGMA table_info($table)", null).use { cursor ->
            val nameIdx = cursor.getColumnIndex("name")
            while (cursor.moveToNext()) {
                if (nameIdx >= 0) {
                    existing.add(cursor.getString(nameIdx))
                }
            }
        }
        if (!existing.contains(column)) {
            db.execSQL("ALTER TABLE $table ADD COLUMN $column $definition")
        }
    }

    private fun createSchema(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_USERS (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_ACCOUNTS (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                type TEXT NOT NULL,
                color TEXT,
                icon TEXT,
                initial_balance REAL DEFAULT 0.0,
                is_active INTEGER DEFAULT 1,
                synced_at TEXT,
                updated_at TEXT NOT NULL,
                is_deleted INTEGER DEFAULT 0
            );
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_CATEGORIES (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                type TEXT NOT NULL,
                icon TEXT,
                color TEXT,
                budget_limit REAL DEFAULT 0.0,
                synced_at TEXT,
                updated_at TEXT NOT NULL,
                is_deleted INTEGER DEFAULT 0
            );
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_TRANSACTIONS (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                account_id TEXT,
                category_id TEXT,
                amount REAL NOT NULL,
                type TEXT NOT NULL,
                payment_method TEXT NOT NULL,
                merchant TEXT,
                description TEXT,
                date TEXT NOT NULL,
                is_business INTEGER DEFAULT 0,
                installment_group_id TEXT,
                installment_number INTEGER,
                installment_total INTEGER,
                installment_total_amount REAL,
                synced_at TEXT,
                updated_at TEXT NOT NULL,
                is_deleted INTEGER DEFAULT 0
            );
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_BUDGETS (
                user_id TEXT NOT NULL,
                category_id TEXT NOT NULL,
                limit_amount REAL NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (user_id, category_id)
            );
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_MONITORED_BANKS (
                user_id TEXT NOT NULL,
                bank_id TEXT NOT NULL,
                package_name TEXT NOT NULL,
                is_enabled INTEGER NOT NULL DEFAULT 1,
                PRIMARY KEY (user_id, bank_id)
            );
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_PENDING_NOTIFICATIONS (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                package_name TEXT NOT NULL,
                original_package_name TEXT NOT NULL,
                title TEXT NOT NULL,
                text TEXT NOT NULL,
                post_time INTEGER NOT NULL,
                notification_key TEXT,
                log_id INTEGER,
                status TEXT NOT NULL DEFAULT 'PENDING',
                created_at TEXT NOT NULL
            );
            """.trimIndent(),
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_NOTIFICATION_LOGS (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                package_name TEXT NOT NULL,
                resolved_package_name TEXT,
                title TEXT NOT NULL,
                text TEXT NOT NULL,
                post_time INTEGER NOT NULL,
                status TEXT NOT NULL,
                reason TEXT,
                parsed_summary TEXT,
                created_at TEXT NOT NULL
            );
            """.trimIndent(),
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS idx_transactions_user_date " +
                "ON $TABLE_TRANSACTIONS(user_id, date DESC)",
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS idx_pending_notifications_time " +
                "ON $TABLE_PENDING_NOTIFICATIONS(post_time ASC)",
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS idx_notification_logs_id " +
                "ON $TABLE_NOTIFICATION_LOGS(id DESC)",
        )
    }

    fun insertTransaction(
        id: String,
        userId: String?,
        title: String,
        amount: Double,
        type: String,
        category: String,
        bankName: String,
        note: String?,
        timestamp: Long,
        timeFormatted: String,
        dateFormatted: String,
        accountId: String? = null,
        paymentMethod: String = "PIX",
        installmentGroupId: String? = null,
        installmentNumber: Int? = null,
        installmentTotal: Int? = null,
        installmentTotalAmount: Double? = null,
        isBusiness: Boolean = false,
    ): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: "guest"
        val now = currentIsoTimestamp()
        val resolvedPaymentMethod = if (paymentMethod.isBlank()) "PIX" else paymentMethod
        val values = ContentValues().apply {
            put("id", id)
            put("user_id", targetUserId)
            if (!accountId.isNullOrBlank()) {
                put("account_id", accountId)
            } else {
                putNull("account_id")
            }
            put("category_id", category)
            put("amount", amount)
            put("type", type)
            put("payment_method", resolvedPaymentMethod)
            put("merchant", title)
            put("description", formatDescription(bankName, note))
            put("date", formatIsoDate(Date(timestamp.coerceAtLeast(0))))
            put("is_business", if (isBusiness) 1 else 0)
            if (!installmentGroupId.isNullOrBlank()) put("installment_group_id", installmentGroupId) else putNull("installment_group_id")
            if (installmentNumber != null && installmentNumber > 0) put("installment_number", installmentNumber) else putNull("installment_number")
            if (installmentTotal != null && installmentTotal > 0) put("installment_total", installmentTotal) else putNull("installment_total")
            if (installmentTotalAmount != null && installmentTotalAmount > 0.0) put("installment_total_amount", installmentTotalAmount) else putNull("installment_total_amount")
            putNull("synced_at")
            put("updated_at", now)
            put("is_deleted", 0)
        }
        return writableDatabase.insertWithOnConflict(
            TABLE_TRANSACTIONS,
            null,
            values,
            SQLiteDatabase.CONFLICT_REPLACE,
        ) != -1L
    }

    fun insertTransaction(
        userId: String,
        amount: Double,
        type: String,
        paymentMethod: String = "PIX",
        merchant: String = "",
        bankName: String = "",
        isBusiness: Boolean = false,
    ): String {
        val id = UUID.randomUUID().toString()
        val now = currentIsoTimestamp()
        val values = ContentValues().apply {
            put("id", id)
            put("user_id", userId)
            put("amount", amount)
            put("type", type)
            put("payment_method", paymentMethod)
            put("merchant", merchant)
            put("description", formatDescription(bankName, null))
            put("date", now)
            put("is_business", if (isBusiness) 1 else 0)
            putNull("synced_at")
            put("updated_at", now)
            put("is_deleted", 0)
        }
        writableDatabase.insertOrThrow(TABLE_TRANSACTIONS, null, values)
        return id
    }

    fun insertTransactionFromNotification(
        userId: String,
        amount: Double,
        type: String,
        paymentMethod: String,
        merchant: String,
        bankName: String,
        isBusiness: Boolean = false,
    ): String = insertTransaction(
        userId = userId,
        amount = amount,
        type = type,
        paymentMethod = paymentMethod,
        merchant = merchant,
        bankName = bankName,
        isBusiness = isBusiness,
    )

    fun markTransactionsSynced(ids: ReadableArray, userId: String?): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: return false
        val now = currentIsoTimestamp()
        val db = writableDatabase
        db.beginTransaction()
        try {
            for (i in 0 until ids.size()) {
                val txId = ids.getString(i) ?: continue
                val values = ContentValues().apply {
                    put("synced_at", now)
                }
                db.update(
                    TABLE_TRANSACTIONS,
                    values,
                    "id = ? AND user_id = ?",
                    arrayOf(txId, targetUserId),
                )
            }
            db.setTransactionSuccessful()
            return true
        } finally {
            db.endTransaction()
        }
    }

    fun getDatabaseHealth(userId: String?): WritableMap {
        val targetUserId = userId ?: getActiveUserId()
        var pendingCount = 0
        var isHealthy = true

        try {
            val cursor = if (targetUserId != null) {
                readableDatabase.rawQuery(
                    "SELECT COUNT(*) FROM $TABLE_TRANSACTIONS WHERE user_id = ? AND synced_at IS NULL AND is_deleted = 0",
                    arrayOf(targetUserId),
                )
            } else {
                readableDatabase.rawQuery(
                    "SELECT COUNT(*) FROM $TABLE_TRANSACTIONS WHERE synced_at IS NULL AND is_deleted = 0",
                    null,
                )
            }
            cursor.use {
                if (it.moveToFirst()) {
                    pendingCount = it.getInt(0)
                }
            }
        } catch (_: Exception) {
            isHealthy = false
        }

        return Arguments.createMap().apply {
            putBoolean("sqliteHealthy", isHealthy)
            putInt("pendingSyncTransactions", pendingCount)
            putString("checkedAt", currentIsoTimestamp())
        }
    }

    fun getTransactionsForUser(userId: String?): WritableArray {
        val targetUserId = userId ?: getActiveUserId() ?: return Arguments.createArray()
        return queryTransactions(
            whereClause = "user_id = ? AND is_deleted = 0",
            whereArgs = arrayOf(targetUserId),
        )
    }

    fun getUnsyncedTransactionsForUser(userId: String?): WritableArray {
        val targetUserId = userId ?: getActiveUserId() ?: return Arguments.createArray()
        return queryTransactions(
            whereClause = "user_id = ? AND synced_at IS NULL AND is_deleted = 0",
            whereArgs = arrayOf(targetUserId),
        )
    }

    private fun queryTransactions(whereClause: String, whereArgs: Array<String>): WritableArray {
        val transactions = Arguments.createArray()
        val cursor = readableDatabase.rawQuery(
            """
            SELECT id, user_id, account_id, category_id, amount, type, payment_method, merchant, description, date,
                   is_business, installment_group_id, installment_number, installment_total, installment_total_amount
            FROM $TABLE_TRANSACTIONS
            WHERE $whereClause
            ORDER BY date DESC
            """.trimIndent(),
            whereArgs,
        )

        cursor.use {
            val idIndex = it.getColumnIndexOrThrow("id")
            val userIdIndex = it.getColumnIndexOrThrow("user_id")
            val accountIdIndex = it.getColumnIndexOrThrow("account_id")
            val categoryIndex = it.getColumnIndexOrThrow("category_id")
            val amountIndex = it.getColumnIndexOrThrow("amount")
            val typeIndex = it.getColumnIndexOrThrow("type")
            val paymentMethodIndex = it.getColumnIndexOrThrow("payment_method")
            val merchantIndex = it.getColumnIndexOrThrow("merchant")
            val descriptionIndex = it.getColumnIndexOrThrow("description")
            val dateIndex = it.getColumnIndexOrThrow("date")
            val isBusinessIdx = it.getColumnIndexOrThrow("is_business")
            val instGroupIdx = it.getColumnIndexOrThrow("installment_group_id")
            val instNumIdx = it.getColumnIndexOrThrow("installment_number")
            val instTotalIdx = it.getColumnIndexOrThrow("installment_total")
            val instTotalAmtIdx = it.getColumnIndexOrThrow("installment_total_amount")

            while (it.moveToNext()) {
                val date = it.getString(dateIndex) ?: currentIsoTimestamp()
                val timestamp = parseIsoDate(date)
                val description = it.getString(descriptionIndex) ?: ""
                val occurredAt = Date(timestamp)
                val accountId = if (it.isNull(accountIdIndex)) null else it.getString(accountIdIndex)
                val paymentMethod = it.getString(paymentMethodIndex) ?: "PIX"
                val isBusiness = !it.isNull(isBusinessIdx) && it.getInt(isBusinessIdx) == 1
                val instGroupId = if (it.isNull(instGroupIdx)) null else it.getString(instGroupIdx)
                val instNum = if (it.isNull(instNumIdx)) null else it.getInt(instNumIdx)
                val instTotal = if (it.isNull(instTotalIdx)) null else it.getInt(instTotalIdx)
                val instTotalAmt = if (it.isNull(instTotalAmtIdx)) null else it.getDouble(instTotalAmtIdx)

                transactions.pushMap(
                    Arguments.createMap().apply {
                        putString("id", it.getString(idIndex))
                        putString("userId", it.getString(userIdIndex))
                        if (accountId != null) {
                            putString("accountId", accountId)
                            putString("account_id", accountId)
                        }
                        putString("title", it.getString(merchantIndex) ?: "Transaction")
                        putDouble("amount", it.getDouble(amountIndex))
                        putString("type", it.getString(typeIndex))
                        putString("paymentMethod", paymentMethod)
                        putString("category", it.getString(categoryIndex) ?: "others")
                        putString("bankName", extractBankName(description))
                        putString("note", extractUserNote(description))
                        putBoolean("isBusiness", isBusiness)
                        if (!instGroupId.isNullOrBlank()) putString("installmentGroupId", instGroupId)
                        if (instNum != null && instNum > 0) putInt("installmentNumber", instNum)
                        if (instTotal != null && instTotal > 0) putInt("installmentTotal", instTotal)
                        if (instTotalAmt != null && instTotalAmt > 0.0) putDouble("installmentTotalAmount", instTotalAmt)
                        putDouble("timestamp", timestamp.toDouble())
                        putString("timeFormatted", formatTime(occurredAt))
                        putString("dateFormatted", formatDisplayDate(occurredAt))
                        putString("dateGroup", "TODAY")
                    },
                )
            }
        }
        return transactions
    }

    // --- PENDING NOTIFICATIONS QUEUE & LOGS ---
    fun enqueuePendingNotification(
        packageName: String,
        originalPackageName: String,
        title: String,
        text: String,
        postTime: Long,
        notificationKey: String?,
        logId: Long?,
    ): Long {
        val values = ContentValues().apply {
            put("package_name", packageName)
            put("original_package_name", originalPackageName)
            put("title", title)
            put("text", text)
            put("post_time", postTime)
            if (notificationKey != null) put("notification_key", notificationKey) else putNull("notification_key")
            if (logId != null && logId > 0) put("log_id", logId) else putNull("log_id")
            put("status", "PENDING")
            put("created_at", currentIsoTimestamp())
        }
        return writableDatabase.insert(TABLE_PENDING_NOTIFICATIONS, null, values)
    }

    fun getPendingNotifications(limit: Int = 50): WritableArray {
        val result = Arguments.createArray()
        val safeLimit = limit.coerceIn(1, 200)
        val cursor = readableDatabase.rawQuery(
            """
            SELECT id, package_name, original_package_name, title, text, post_time, notification_key, log_id, status, created_at
            FROM $TABLE_PENDING_NOTIFICATIONS
            ORDER BY post_time ASC, id ASC
            LIMIT ?
            """.trimIndent(),
            arrayOf(safeLimit.toString()),
        )
        cursor.use {
            val idIdx = it.getColumnIndexOrThrow("id")
            val pkgIdx = it.getColumnIndexOrThrow("package_name")
            val origPkgIdx = it.getColumnIndexOrThrow("original_package_name")
            val titleIdx = it.getColumnIndexOrThrow("title")
            val textIdx = it.getColumnIndexOrThrow("text")
            val postTimeIdx = it.getColumnIndexOrThrow("post_time")
            val keyIdx = it.getColumnIndexOrThrow("notification_key")
            val logIdIdx = it.getColumnIndexOrThrow("log_id")
            val statusIdx = it.getColumnIndexOrThrow("status")
            val createdAtIdx = it.getColumnIndexOrThrow("created_at")

            while (it.moveToNext()) {
                result.pushMap(
                    Arguments.createMap().apply {
                        putDouble("id", it.getLong(idIdx).toDouble())
                        putString("packageName", it.getString(pkgIdx))
                        putString("originalPackageName", it.getString(origPkgIdx))
                        putString("title", it.getString(titleIdx))
                        putString("text", it.getString(textIdx))
                        putDouble("postTime", it.getLong(postTimeIdx).toDouble())
                        if (!it.isNull(keyIdx)) putString("notificationKey", it.getString(keyIdx))
                        if (!it.isNull(logIdIdx)) putDouble("logId", it.getLong(logIdIdx).toDouble())
                        putString("status", it.getString(statusIdx))
                        putString("createdAt", it.getString(createdAtIdx))
                    },
                )
            }
        }
        return result
    }

    fun markPendingNotificationsProcessed(ids: ReadableArray): Boolean {
        if (ids.size() == 0) return true
        val db = writableDatabase
        db.beginTransaction()
        try {
            for (i in 0 until ids.size()) {
                val idVal = ids.getDouble(i).toLong()
                if (idVal > 0) {
                    db.delete(TABLE_PENDING_NOTIFICATIONS, "id = ?", arrayOf(idVal.toString()))
                }
            }
            db.setTransactionSuccessful()
            return true
        } finally {
            db.endTransaction()
        }
    }

    fun getPendingNotificationsCount(): Int {
        val cursor = readableDatabase.rawQuery(
            "SELECT COUNT(*) FROM $TABLE_PENDING_NOTIFICATIONS",
            null,
        )
        return cursor.use { if (it.moveToFirst()) it.getInt(0) else 0 }
    }

    fun hasRecentNotificationDuplicate(
        resolvedPackageName: String,
        notificationKey: String?,
        postTime: Long,
        title: String,
        text: String,
        windowMs: Long = 60_000L,
    ): Boolean {
        val minPostTime = (postTime - windowMs).coerceAtLeast(0L)
        val maxPostTime = postTime + windowMs

        // 1. Mesmo notification_key já enfileirado com o mesmo postTime ou dentro da janela
        if (!notificationKey.isNullOrBlank()) {
            val keyCursor = readableDatabase.rawQuery(
                """
                SELECT 1 FROM $TABLE_PENDING_NOTIFICATIONS
                WHERE notification_key = ? AND post_time BETWEEN ? AND ?
                LIMIT 1
                """.trimIndent(),
                arrayOf(notificationKey, minPostTime.toString(), maxPostTime.toString()),
            )
            val foundPendingKey = keyCursor.use { it.moveToFirst() }
            if (foundPendingKey) return true
        }

        // 2. Mesmo pacote + título + texto já registrado/aceito dentro da janela (protege contra rebind do serviço)
        val logCursor = readableDatabase.rawQuery(
            """
            SELECT 1 FROM $TABLE_NOTIFICATION_LOGS
            WHERE resolved_package_name = ?
              AND title = ?
              AND text = ?
              AND post_time BETWEEN ? AND ?
              AND status IN ('QUEUED_FOR_PARSE', 'QUEUED_BACKGROUND', 'PARSED_TRANSACTION')
            LIMIT 1
            """.trimIndent(),
            arrayOf(
                resolvedPackageName,
                title.take(240),
                text.take(600),
                minPostTime.toString(),
                maxPostTime.toString(),
            ),
        )
        return logCursor.use { it.moveToFirst() }
    }

    fun insertNotificationLog(
        packageName: String,
        resolvedPackageName: String?,
        title: String,
        text: String,
        postTime: Long,
        status: String,
        reason: String?,
        parsedSummary: String? = null,
    ): Long {
        val db = writableDatabase
        val values = ContentValues().apply {
            put("package_name", packageName)
            if (resolvedPackageName != null) put("resolved_package_name", resolvedPackageName) else putNull("resolved_package_name")
            put("title", title.take(240))
            put("text", text.take(600))
            put("post_time", postTime)
            put("status", status)
            if (reason != null) put("reason", reason.take(300)) else putNull("reason")
            if (parsedSummary != null) put("parsed_summary", parsedSummary.take(240)) else putNull("parsed_summary")
            put("created_at", currentIsoTimestamp())
        }
        val insertedId = db.insert(TABLE_NOTIFICATION_LOGS, null, values)
        if (insertedId > 0) {
            db.execSQL(
                "DELETE FROM $TABLE_NOTIFICATION_LOGS WHERE id NOT IN " +
                    "(SELECT id FROM $TABLE_NOTIFICATION_LOGS ORDER BY id DESC LIMIT $MAX_NOTIFICATION_LOGS)",
            )
        }
        return insertedId
    }

    fun updateNotificationLog(
        logId: Long,
        status: String,
        reason: String?,
        parsedSummary: String?,
    ): Boolean {
        if (logId <= 0) return false
        val values = ContentValues().apply {
            put("status", status)
            if (reason != null) put("reason", reason.take(300)) else putNull("reason")
            if (parsedSummary != null) put("parsed_summary", parsedSummary.take(240)) else putNull("parsed_summary")
        }
        return writableDatabase.update(
            TABLE_NOTIFICATION_LOGS,
            values,
            "id = ?",
            arrayOf(logId.toString()),
        ) > 0
    }

    fun getNotificationLogs(limit: Int = 60): WritableArray {
        val logs = Arguments.createArray()
        val safeLimit = limit.coerceIn(1, MAX_NOTIFICATION_LOGS)
        val cursor = readableDatabase.rawQuery(
            """
            SELECT id, package_name, resolved_package_name, title, text, post_time, status, reason, parsed_summary, created_at
            FROM $TABLE_NOTIFICATION_LOGS
            ORDER BY id DESC
            LIMIT ?
            """.trimIndent(),
            arrayOf(safeLimit.toString()),
        )
        cursor.use {
            val idIdx = it.getColumnIndexOrThrow("id")
            val pkgIdx = it.getColumnIndexOrThrow("package_name")
            val resolvedIdx = it.getColumnIndexOrThrow("resolved_package_name")
            val titleIdx = it.getColumnIndexOrThrow("title")
            val textIdx = it.getColumnIndexOrThrow("text")
            val postTimeIdx = it.getColumnIndexOrThrow("post_time")
            val statusIdx = it.getColumnIndexOrThrow("status")
            val reasonIdx = it.getColumnIndexOrThrow("reason")
            val summaryIdx = it.getColumnIndexOrThrow("parsed_summary")
            val createdAtIdx = it.getColumnIndexOrThrow("created_at")

            while (it.moveToNext()) {
                logs.pushMap(
                    Arguments.createMap().apply {
                        putDouble("id", it.getLong(idIdx).toDouble())
                        putString("packageName", it.getString(pkgIdx))
                        if (!it.isNull(resolvedIdx)) putString("resolvedPackageName", it.getString(resolvedIdx))
                        putString("title", it.getString(titleIdx))
                        putString("text", it.getString(textIdx))
                        putDouble("postTime", it.getLong(postTimeIdx).toDouble())
                        putString("status", it.getString(statusIdx))
                        if (!it.isNull(reasonIdx)) putString("reason", it.getString(reasonIdx))
                        if (!it.isNull(summaryIdx)) putString("parsedSummary", it.getString(summaryIdx))
                        putString("createdAt", it.getString(createdAtIdx))
                    },
                )
            }
        }
        return logs
    }

    fun clearNotificationLogs(): Boolean {
        writableDatabase.delete(TABLE_NOTIFICATION_LOGS, null, null)
        return true
    }

    fun deleteTransaction(id: String, userId: String?): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: return false
        val values = ContentValues().apply {
            put("is_deleted", 1)
            put("updated_at", currentIsoTimestamp())
            putNull("synced_at")
        }
        return writableDatabase.update(
            TABLE_TRANSACTIONS,
            values,
            "id = ? AND user_id = ?",
            arrayOf(id, targetUserId),
        ) > 0
    }

    fun deleteInstallmentGroup(groupId: String, userId: String?): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: return false
        if (groupId.isBlank()) return false
        val values = ContentValues().apply {
            put("is_deleted", 1)
            put("updated_at", currentIsoTimestamp())
            putNull("synced_at")
        }
        return writableDatabase.update(
            TABLE_TRANSACTIONS,
            values,
            "installment_group_id = ? AND user_id = ?",
            arrayOf(groupId, targetUserId),
        ) > 0
    }

    // --- ACCOUNTS (CARTEIRAS) ---
    fun insertAccount(
        id: String,
        userId: String?,
        name: String,
        type: String,
        color: String? = null,
        icon: String? = null,
        initialBalance: Double = 0.0,
        isActive: Boolean = true,
    ): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: "guest"
        val now = currentIsoTimestamp()
        val values = ContentValues().apply {
            put("id", id)
            put("user_id", targetUserId)
            put("name", name)
            put("type", type)
            put("color", color ?: "#10B981")
            put("icon", icon ?: "wallet")
            put("initial_balance", initialBalance)
            put("is_active", if (isActive) 1 else 0)
            putNull("synced_at")
            put("updated_at", now)
            put("is_deleted", 0)
        }
        return writableDatabase.insertWithOnConflict(
            TABLE_ACCOUNTS,
            null,
            values,
            SQLiteDatabase.CONFLICT_REPLACE,
        ) != -1L
    }

    fun updateAccount(
        id: String,
        userId: String?,
        name: String,
        type: String,
        color: String? = null,
        icon: String? = null,
        initialBalance: Double = 0.0,
        isActive: Boolean = true,
    ): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: "guest"
        val now = currentIsoTimestamp()
        val values = ContentValues().apply {
            put("name", name)
            put("type", type)
            if (color != null) put("color", color)
            if (icon != null) put("icon", icon)
            put("initial_balance", initialBalance)
            put("is_active", if (isActive) 1 else 0)
            putNull("synced_at")
            put("updated_at", now)
        }
        return writableDatabase.update(
            TABLE_ACCOUNTS,
            values,
            "id = ? AND user_id = ?",
            arrayOf(id, targetUserId),
        ) > 0
    }

    fun deleteAccount(id: String, userId: String?): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: return false
        val now = currentIsoTimestamp()
        val values = ContentValues().apply {
            put("is_deleted", 1)
            putNull("synced_at")
            put("updated_at", now)
        }
        return writableDatabase.update(
            TABLE_ACCOUNTS,
            values,
            "id = ? AND user_id = ?",
            arrayOf(id, targetUserId),
        ) > 0
    }

    fun getAccountsForUser(userId: String?): WritableArray {
        val accounts = Arguments.createArray()
        val targetUserId = userId ?: getActiveUserId() ?: return accounts
        val cursor = readableDatabase.rawQuery(
            """
            SELECT id, user_id, name, type, color, icon, initial_balance, is_active, updated_at
            FROM $TABLE_ACCOUNTS
            WHERE user_id = ? AND is_deleted = 0
            ORDER BY updated_at DESC
            """.trimIndent(),
            arrayOf(targetUserId),
        )
        cursor.use {
            val idIdx = it.getColumnIndexOrThrow("id")
            val userIdIdx = it.getColumnIndexOrThrow("user_id")
            val nameIdx = it.getColumnIndexOrThrow("name")
            val typeIdx = it.getColumnIndexOrThrow("type")
            val colorIdx = it.getColumnIndexOrThrow("color")
            val iconIdx = it.getColumnIndexOrThrow("icon")
            val balanceIdx = it.getColumnIndexOrThrow("initial_balance")
            val activeIdx = it.getColumnIndexOrThrow("is_active")

            while (it.moveToNext()) {
                accounts.pushMap(
                    Arguments.createMap().apply {
                        putString("id", it.getString(idIdx))
                        putString("userId", it.getString(userIdIdx))
                        putString("user_id", it.getString(userIdIdx))
                        putString("name", it.getString(nameIdx))
                        putString("type", it.getString(typeIdx))
                        putString("color", if (it.isNull(colorIdx)) "#10B981" else it.getString(colorIdx))
                        putString("icon", if (it.isNull(iconIdx)) "wallet" else it.getString(iconIdx))
                        putDouble("initialBalance", it.getDouble(balanceIdx))
                        putDouble("initial_balance", it.getDouble(balanceIdx))
                        putBoolean("isActive", it.getInt(activeIdx) == 1)
                        putBoolean("is_active", it.getInt(activeIdx) == 1)
                    },
                )
            }
        }
        return accounts
    }

    fun markAccountsSynced(ids: ReadableArray, userId: String?): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: return false
        val now = currentIsoTimestamp()
        val db = writableDatabase
        db.beginTransaction()
        try {
            for (i in 0 until ids.size()) {
                val accountId = ids.getString(i) ?: continue
                val values = ContentValues().apply {
                    put("synced_at", now)
                }
                db.update(TABLE_ACCOUNTS, values, "id = ? AND user_id = ?", arrayOf(accountId, targetUserId))
            }
            db.setTransactionSuccessful()
            return true
        } finally {
            db.endTransaction()
        }
    }

    fun saveBudget(userId: String?, categoryId: String, limitAmount: Double): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: return false
        val values = ContentValues().apply {
            put("user_id", targetUserId)
            put("category_id", categoryId)
            put("limit_amount", limitAmount)
            put("updated_at", currentIsoTimestamp())
        }
        return writableDatabase.insertWithOnConflict(
            TABLE_BUDGETS,
            null,
            values,
            SQLiteDatabase.CONFLICT_REPLACE,
        ) != -1L
    }

    fun getBudgetsForUser(userId: String?): WritableMap {
        val budgets = Arguments.createMap()
        val targetUserId = userId ?: getActiveUserId() ?: return budgets
        val cursor = readableDatabase.rawQuery(
            "SELECT category_id, limit_amount FROM $TABLE_BUDGETS WHERE user_id = ?",
            arrayOf(targetUserId),
        )
        cursor.use {
            val categoryIndex = it.getColumnIndexOrThrow("category_id")
            val amountIndex = it.getColumnIndexOrThrow("limit_amount")
            while (it.moveToNext()) {
                budgets.putDouble(it.getString(categoryIndex), it.getDouble(amountIndex))
            }
        }
        return budgets
    }

    fun getMonitoredBanks(userId: String?): WritableArray {
        val targetUserId = userId ?: getActiveUserId() ?: return Arguments.createArray()
        seedMonitoredBanks(targetUserId)

        val enabledByBankId = mutableMapOf<String, Boolean>()
        val cursor = readableDatabase.rawQuery(
            "SELECT bank_id, is_enabled FROM $TABLE_MONITORED_BANKS WHERE user_id = ?",
            arrayOf(targetUserId),
        )
        cursor.use {
            val idIndex = it.getColumnIndexOrThrow("bank_id")
            val enabledIndex = it.getColumnIndexOrThrow("is_enabled")
            while (it.moveToNext()) {
                enabledByBankId[it.getString(idIndex)] = it.getInt(enabledIndex) == 1
            }
        }

        return Arguments.createArray().apply {
            DEFAULT_BANKS.forEach { bank ->
                pushMap(
                    Arguments.createMap().apply {
                        putString("id", bank.id)
                        putString("name", bank.name)
                        putString("packageName", bank.packageName)
                        putBoolean("isEnabled", enabledByBankId[bank.id] ?: true)
                        putString("color", bank.color)
                    },
                )
            }
        }
    }

    fun setBankEnabled(userId: String?, bankId: String, isEnabled: Boolean): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: return false
        val bank = DEFAULT_BANKS.find { it.id == bankId } ?: return false
        val values = ContentValues().apply {
            put("user_id", targetUserId)
            put("bank_id", bank.id)
            put("package_name", bank.packageName)
            put("is_enabled", if (isEnabled) 1 else 0)
        }
        return writableDatabase.insertWithOnConflict(
            TABLE_MONITORED_BANKS,
            null,
            values,
            SQLiteDatabase.CONFLICT_REPLACE,
        ) != -1L
    }

    fun isPackageMonitored(userId: String?, packageName: String): Boolean {
        val targetUserId = userId ?: getActiveUserId() ?: return true
        seedMonitoredBanks(targetUserId)
        val cursor = readableDatabase.rawQuery(
            "SELECT is_enabled FROM $TABLE_MONITORED_BANKS WHERE user_id = ? AND package_name = ?",
            arrayOf(targetUserId, packageName),
        )
        cursor.use {
            return if (it.moveToFirst()) it.getInt(0) == 1 else true
        }
    }

    fun registerUser(id: String, name: String, email: String, password: String): Boolean {
        val now = currentIsoTimestamp()
        val values = ContentValues().apply {
            put("id", id)
            put("name", name.trim())
            put("email", email.trim().lowercase(Locale.ROOT))
            put("password_hash", hashPassword(password))
            put("is_active", 0)
            put("created_at", now)
            put("updated_at", now)
        }
        val success = writableDatabase.insert(TABLE_USERS, null, values) != -1L
        if (success) {
            setActiveUser(id)
        }
        return success
    }

    fun loginUser(email: String, password: String): WritableMap? {
        val cursor = readableDatabase.rawQuery(
            "SELECT id, name, email, created_at FROM $TABLE_USERS WHERE email = ? AND password_hash = ?",
            arrayOf(email.trim().lowercase(Locale.ROOT), hashPassword(password)),
        )
        val user = cursor.use {
            if (!it.moveToFirst()) {
                null
            } else {
                createUserMap(
                    id = it.getString(it.getColumnIndexOrThrow("id")),
                    name = it.getString(it.getColumnIndexOrThrow("name")),
                    email = it.getString(it.getColumnIndexOrThrow("email")),
                    createdAt = it.getString(it.getColumnIndexOrThrow("created_at")),
                )
            }
        }
        if (user != null) {
            setActiveUser(user.getString("id") ?: return null)
        }
        return user
    }

    fun getActiveUser(): WritableMap? {
        val cursor = readableDatabase.rawQuery(
            "SELECT id, name, email, created_at FROM $TABLE_USERS WHERE is_active = 1 LIMIT 1",
            null,
        )
        return cursor.use {
            if (!it.moveToFirst()) {
                null
            } else {
                createUserMap(
                    id = it.getString(it.getColumnIndexOrThrow("id")),
                    name = it.getString(it.getColumnIndexOrThrow("name")),
                    email = it.getString(it.getColumnIndexOrThrow("email")),
                    createdAt = it.getString(it.getColumnIndexOrThrow("created_at")),
                )
            }
        }
    }

    fun clearSession() {
        val values = ContentValues().apply {
            put("is_active", 0)
            put("updated_at", currentIsoTimestamp())
        }
        writableDatabase.update(TABLE_USERS, values, "is_active = 1", null)
    }

    private fun getActiveUserId(): String? = getActiveUser()?.getString("id")

    private fun setActiveUser(userId: String) {
        val db = writableDatabase
        val now = currentIsoTimestamp()
        db.beginTransaction()
        try {
            val deactivate = ContentValues().apply {
                put("is_active", 0)
                put("updated_at", now)
            }
            db.update(TABLE_USERS, deactivate, "is_active = 1", null)

            val activate = ContentValues().apply {
                put("is_active", 1)
                put("updated_at", now)
            }
            db.update(TABLE_USERS, activate, "id = ?", arrayOf(userId))
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    private fun seedMonitoredBanks(userId: String) {
        val db = writableDatabase
        DEFAULT_BANKS.forEach { bank ->
            val values = ContentValues().apply {
                put("user_id", userId)
                put("bank_id", bank.id)
                put("package_name", bank.packageName)
                put("is_enabled", 1)
            }
            db.insertWithOnConflict(
                TABLE_MONITORED_BANKS,
                null,
                values,
                SQLiteDatabase.CONFLICT_IGNORE,
            )
        }
    }

    private fun formatDescription(bankName: String, note: String?): String {
        val trimmedBankName = bankName.trim()
        val trimmedNote = note?.trim().orEmpty()
        if (trimmedBankName.isEmpty()) {
            return trimmedNote
        }
        return if (trimmedNote.isEmpty()) {
            "$BANK_DESCRIPTION_PREFIX$trimmedBankName]"
        } else {
            "$BANK_DESCRIPTION_PREFIX$trimmedBankName]\n$trimmedNote"
        }
    }

    private fun extractBankName(description: String): String {
        if (!description.startsWith(BANK_DESCRIPTION_PREFIX)) {
            return "Manual"
        }
        val endIndex = description.indexOf(']')
        return if (endIndex > BANK_DESCRIPTION_PREFIX.length) {
            description.substring(BANK_DESCRIPTION_PREFIX.length, endIndex)
        } else {
            "Manual"
        }
    }

    private fun extractUserNote(description: String): String {
        if (!description.startsWith(BANK_DESCRIPTION_PREFIX)) {
            return description
        }
        val newlineIndex = description.indexOf('\n')
        return if (newlineIndex >= 0) description.substring(newlineIndex + 1) else ""
    }

    private fun createUserMap(id: String, name: String, email: String, createdAt: String): WritableMap {
        return Arguments.createMap().apply {
            putString("id", id)
            putString("name", name)
            putString("email", email)
            putDouble("createdAt", parseIsoDate(createdAt).toDouble())
        }
    }

    private fun hashPassword(password: String): String {
        return MessageDigest.getInstance("SHA-256")
            .digest(password.toByteArray(Charsets.UTF_8))
            .joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) }
    }

    private fun formatIsoDate(date: Date): String {
        val formatter = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        formatter.timeZone = TimeZone.getTimeZone("UTC")
        return formatter.format(date)
    }

    private fun parseIsoDate(value: String): Long {
        val patterns = listOf("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", "yyyy-MM-dd'T'HH:mm:ss'Z'")
        patterns.forEach { pattern ->
            try {
                val formatter = SimpleDateFormat(pattern, Locale.US)
                formatter.timeZone = TimeZone.getTimeZone("UTC")
                return formatter.parse(value)?.time ?: 0L
            } catch (_: Exception) {
                // Try the next supported ISO-8601 format.
            }
        }
        return 0L
    }

    private fun formatTime(date: Date): String {
        return SimpleDateFormat("HH:mm", Locale.getDefault()).format(date)
    }

    private fun formatDisplayDate(date: Date): String {
        return SimpleDateFormat("dd 'de' MMMM 'de' yyyy", Locale.getDefault()).format(date)
    }
}
