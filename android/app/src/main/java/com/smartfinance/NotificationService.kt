package com.smartfinance

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import java.text.Normalizer

class NotificationService : NotificationListenerService() {

    companion object {
        private const val TAG = "NotificationService"
        private const val PREFS_NAME = "syncpay_notification_prefs"
        private const val PREF_ACTIVE_PACKAGES = "active_packages"
        private const val DEDUP_WINDOW_MS = 60_000L
        private const val MAX_DEDUP_ENTRIES = 80

        // Lista de pacotes padrão autorizados (inclui variantes reais de apps bancários e carteiras NFC)
        val DEFAULT_PACKAGES = setOf(
            "com.nu.production",                  // Nubank
            "com.picpay",                         // PicPay
            "com.picpay.business",                // PicPay Negócios
            "br.com.intermedium",                 // Banco Inter
            "com.itau",                           // Itaú
            "com.itau.pers",                      // Itaú Personnalité
            "com.itaucard.activity",              // Itaú Cartões
            "com.itau.iti",                       // iti Itaú
            "com.itau.empresas",                  // Itaú Empresas
            "br.com.bb.android",                  // Banco do Brasil
            "br.com.bb.ourocard",                 // Ourocard BB
            "br.com.santander.usuario",           // Santander (antigo)
            "com.santander.app",                  // Santander Brasil
            "br.com.santander.way",               // Santander Way
            "com.bradesco",                       // Bradesco
            "br.com.bradesco.cartoes",            // Bradesco Cartões
            "br.com.bradesco.next",               // Next
            "br.com.gabba.Caixa",                 // Caixa Econômica
            "br.com.caixa.tem",                   // Caixa Tem
            "br.com.caixa.cartoes",               // Cartões Caixa
            "com.c6bank.app",                     // C6 Bank
            "com.mercadopago.wallet",             // Mercado Pago
            "br.com.uol.ps.myaccount",            // PagBank / PagSeguro
            "com.google.android.apps.walletnfcrel", // Google Wallet
            "com.samsung.android.spay",           // Samsung Wallet / Samsung Pay
            "com.android.shell",                  // Emulador ADB Shell (Debug/Admin)
        )

        private val SYSTEM_NOISE_PACKAGES = setOf(
            "android",
            "com.android.systemui",
            "com.samsung.android.incallui",
            "com.sec.android.app.launcher",
            "com.google.android.gms",
        )

        @Volatile
        var activePackages: Set<String> = DEFAULT_PACKAGES

        @Volatile
        var isConnected: Boolean = false

        @Volatile
        var lastConnectedAt: Long = 0L

        @Volatile
        var lastNotificationAt: Long = 0L

        private val recentNotificationMap = LinkedHashMap<String, Long>()
        private val dedupLock = Any()

        private val DIACRITICS_REGEX = Regex("\\p{InCombiningDiacriticalMarks}+")

        // Blacklist de termos de segurança (2FA / Senhas / Tokens) - sem acentos (comparado após normalização)
        private val SECURITY_BLACKLIST = listOf(
            "codigo", "token", "senha", "verificacao",
            "seguranca", "chave de seguranca", "autenticacao", "2fa", "otp",
        )

        // Blacklist de transações negadas / agendamentos / lembretes não efetivados
        private val DECLINED_BLACKLIST = listOf(
            "compra negada", "compra recusada", "compra nao aprovada", "compra cancelada",
            "transacao negada", "transacao recusada",
            "pagamento recusado", "pagamento negado", "pagamento nao realizado",
            "pix nao realizado", "pix recusado",
            "saldo insuficiente", "limite insuficiente", "cartao bloqueado",
            "agendado para", "agendamento de",
            "boleto disponivel", "boleto vence", "conta vence",
        )

        // Blacklist de promoções, ofertas e propagandas bancárias - sem acentos
        private val PROMOTIONAL_BLACKLIST = listOf(
            "promocao", "promocoes", "oferta", "ofertas", "desconto", "descontos",
            "cashback", "de volta", "cupom", "cupons", "aproveite", "aproveitar",
            "garanta", "imperdivel", "imperdiveis", "emprestimo", "emprestimos",
            "pre-aprovado", "pre aprovado", "limite aumentado", "limite extra",
            "aumento de limite", "aumente seu limite", "rendimento", "rendeu",
            "investimento", "investimentos", "cdi", "cripto", "nucoin",
            "bonus", "sorteio", "sorteios", "premio", "premios",
            "indique e ganhe", "indique um amigo", "convide amigos", "seguro celular",
            "seguro de vida", "fatura fechada", "fatura do seu cartao fechou",
            "fatura fechou", "fatura disponivel", "sua fatura vence",
            "lembrete de fatura", "novidade no app", "conheca as vantagens",
            "conheca o novo", "experimente o novo", "compre com desconto",
            "parcelamento de fatura", "renegocie sua divida", "renegociacao",
        )

        fun loadActivePackages(context: Context): Set<String> {
            val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            if (!prefs.contains(PREF_ACTIVE_PACKAGES)) {
                activePackages = DEFAULT_PACKAGES
                return DEFAULT_PACKAGES
            }
            val saved = prefs.getStringSet(PREF_ACTIVE_PACKAGES, null)
            val resolved = if (saved == null) DEFAULT_PACKAGES else saved.toSet()
            activePackages = resolved
            return resolved
        }

        fun saveActivePackages(context: Context, packages: Set<String>) {
            val cleaned = packages.map { it.trim() }.filter { it.isNotEmpty() }.toSet()
            activePackages = cleaned
            val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit().putStringSet(PREF_ACTIVE_PACKAGES, cleaned).apply()
        }

        private fun normalizeForMatch(value: String): String {
            if (value.isBlank()) return ""
            val nfd = Normalizer.normalize(value, Normalizer.Form.NFD)
            return DIACRITICS_REGEX.replace(nfd, "").lowercase()
        }

        private fun looksFinancial(title: String, text: String): Boolean {
            val normalized = normalizeForMatch("$title $text")
            return normalized.contains("r$") ||
                normalized.contains("pix") ||
                normalized.contains("compra") ||
                normalized.contains("banco") ||
                normalized.contains("bank") ||
                normalized.contains("pay") ||
                normalized.contains("wallet") ||
                normalized.contains("cartao") ||
                normalized.contains("transfer") ||
                normalized.contains("pagou") ||
                normalized.contains("recebeu")
        }

        private fun isDuplicateRecent(
            packageName: String,
            title: String,
            text: String,
            notificationKey: String?,
            postTime: Long,
            nowMs: Long,
        ): Boolean {
            val contentKey = "content:$packageName|${normalizeForMatch(title.trim())}|${normalizeForMatch(text.trim())}"
            val notifKey = if (!notificationKey.isNullOrBlank()) {
                "sbn:$notificationKey|$postTime"
            } else {
                null
            }
            synchronized(dedupLock) {
                val iterator = recentNotificationMap.entries.iterator()
                while (iterator.hasNext()) {
                    val entry = iterator.next()
                    if (nowMs - entry.value > DEDUP_WINDOW_MS) {
                        iterator.remove()
                    }
                }
                val prevContentTime = recentNotificationMap[contentKey]
                val prevNotifTime = if (notifKey != null) recentNotificationMap[notifKey] else null
                if ((prevContentTime != null && (nowMs - prevContentTime) <= DEDUP_WINDOW_MS) ||
                    (prevNotifTime != null && (nowMs - prevNotifTime) <= DEDUP_WINDOW_MS)
                ) {
                    return true
                }
                recentNotificationMap[contentKey] = nowMs
                if (notifKey != null) {
                    recentNotificationMap[notifKey] = nowMs
                }
                while (recentNotificationMap.size > MAX_DEDUP_ENTRIES) {
                    val firstKey = recentNotificationMap.keys.firstOrNull() ?: break
                    recentNotificationMap.remove(firstKey)
                }
                return false
            }
        }

        private fun getExtraText(extras: Bundle?, key: String): String {
            if (extras == null) return ""
            return try {
                extras.getCharSequence(key)?.toString()?.trim().orEmpty()
            } catch (_: Exception) {
                try {
                    extras.getString(key)?.trim().orEmpty()
                } catch (_: Exception) {
                    ""
                }
            }
        }

        fun extractTitleAndText(notification: Notification?): Pair<String, String> {
            if (notification == null) return "" to ""
            val extras = notification.extras

            val baseTitle = getExtraText(extras, Notification.EXTRA_TITLE)
            val bigTitle = getExtraText(extras, Notification.EXTRA_TITLE_BIG)
            val title = when {
                bigTitle.isNotEmpty() && baseTitle.isEmpty() -> bigTitle
                bigTitle.isNotEmpty() && bigTitle.contains(baseTitle, ignoreCase = true) -> bigTitle
                baseTitle.isNotEmpty() && bigTitle.isNotEmpty() &&
                    !baseTitle.contains(bigTitle, ignoreCase = true) -> "$baseTitle - $bigTitle"
                else -> baseTitle
            }

            val bigText = getExtraText(extras, Notification.EXTRA_BIG_TEXT)
            val standardText = getExtraText(extras, Notification.EXTRA_TEXT)
            val subText = getExtraText(extras, Notification.EXTRA_SUB_TEXT)
            val ticker = notification.tickerText?.toString()?.trim().orEmpty()

            val linesText = try {
                extras?.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
                    ?.mapNotNull { it?.toString()?.trim()?.takeIf(String::isNotEmpty) }
                    ?.joinToString(" | ")
                    .orEmpty()
            } catch (_: Exception) {
                ""
            }

            val standardPrefix = standardText.removeSuffix("...").removeSuffix("…").trim()
            val bigCoversStandard = bigText.isNotEmpty() && (
                standardText.isEmpty() ||
                    bigText.contains(standardText, ignoreCase = true) ||
                    (standardPrefix.length >= 8 && bigText.contains(standardPrefix, ignoreCase = true))
                )

            val body = when {
                bigText.isNotEmpty() && !bigCoversStandard -> "$standardText | $bigText"
                bigText.isNotEmpty() -> bigText
                standardText.isNotEmpty() && linesText.isNotEmpty() &&
                    !linesText.contains(standardText, ignoreCase = true) -> "$standardText | $linesText"
                standardText.isNotEmpty() -> standardText
                linesText.isNotEmpty() -> linesText
                subText.isNotEmpty() -> subText
                ticker.isNotEmpty() -> ticker
                else -> ""
            }

            return title to body
        }

        private fun mapShellPackage(
            originalPackageName: String,
            tag: String?,
            title: String,
            text: String,
        ): String {
            val tagLower = tag?.lowercase().orEmpty()
            val contentLower = normalizeForMatch("$title $text")
            return when {
                tagLower.contains("picpay") || contentLower.contains("picpay") -> "com.picpay"
                tagLower.contains("nu") || contentLower.contains("nubank") -> "com.nu.production"
                tagLower.contains("inter") || contentLower.contains("banco inter") || contentLower.contains("inter") -> "br.com.intermedium"
                tagLower.contains("itau") || contentLower.contains("itau") -> "com.itau"
                tagLower.contains("bb") || contentLower.contains("banco do brasil") || contentLower.contains("ourocard") -> "br.com.bb.android"
                tagLower.contains("santander") || contentLower.contains("santander") -> "com.santander.app"
                tagLower.contains("bradesco") || contentLower.contains("bradesco") -> "com.bradesco"
                tagLower.contains("caixa") || contentLower.contains("caixa") -> "br.com.gabba.Caixa"
                tagLower.contains("c6") || contentLower.contains("c6 bank") -> "com.c6bank.app"
                tagLower.contains("mercadopago") || contentLower.contains("mercado pago") -> "com.mercadopago.wallet"
                tagLower.contains("pagbank") || contentLower.contains("pagbank") || contentLower.contains("pagseguro") -> "br.com.uol.ps.myaccount"
                tagLower.contains("google") || contentLower.contains("google wallet") -> "com.google.android.apps.walletnfcrel"
                tagLower.contains("samsung") || contentLower.contains("samsung wallet") || contentLower.contains("samsung pay") -> "com.samsung.android.spay"
                !tag.isNullOrBlank() -> tag
                else -> originalPackageName
            }
        }

        fun processIncomingNotification(
            context: Context,
            originalPackageName: String,
            rawTitle: String,
            rawText: String,
            postTime: Long,
            tag: String? = null,
            notificationKey: String? = null,
            isSimulated: Boolean = false,
        ): Pair<Long, Long?> {
            val nowMs = System.currentTimeMillis()
            lastNotificationAt = nowMs

            if (rawTitle.isBlank() && rawText.isBlank()) {
                return -1L to null
            }

            val currentActive = loadActivePackages(context)
            var resolvedPackage = originalPackageName

            if (originalPackageName == "com.android.shell" &&
                (BuildConfig.DEBUG || currentActive.contains("com.android.shell") || isSimulated)
            ) {
                resolvedPackage = mapShellPackage(originalPackageName, tag, rawTitle, rawText)
            }

            val db = AppDatabaseHelper.getInstance(context)

            val isAllowed = isSimulated ||
                currentActive.contains(resolvedPackage) ||
                currentActive.contains(originalPackageName) ||
                (BuildConfig.DEBUG && originalPackageName == "com.android.shell")

            if (!isAllowed) {
                val financialHint = looksFinancial(rawTitle, rawText)
                if (!SYSTEM_NOISE_PACKAGES.contains(originalPackageName) || financialHint) {
                    val loggedText = if (financialHint) {
                        rawText
                    } else {
                        "[Conteúdo ocultado - app não bancário]"
                    }
                    val logId = db.insertNotificationLog(
                        packageName = originalPackageName,
                        resolvedPackageName = resolvedPackage,
                        title = if (financialHint) rawTitle else originalPackageName,
                        text = loggedText,
                        postTime = postTime,
                        status = "IGNORED_PACKAGE",
                        reason = "Pacote '$originalPackageName' não está na lista de bancos monitorados.",
                    )
                    return logId to null
                }
                return -1L to null
            }

            if (!isSimulated &&
                (
                    isDuplicateRecent(resolvedPackage, rawTitle, rawText, notificationKey, postTime, nowMs) ||
                        db.hasRecentNotificationDuplicate(
                            resolvedPackageName = resolvedPackage,
                            notificationKey = notificationKey,
                            postTime = postTime,
                            title = rawTitle,
                            text = rawText,
                            windowMs = DEDUP_WINDOW_MS,
                        )
                    )
            ) {
                val logId = db.insertNotificationLog(
                    packageName = originalPackageName,
                    resolvedPackageName = resolvedPackage,
                    title = rawTitle,
                    text = rawText,
                    postTime = postTime,
                    status = "IGNORED_DUPLICATE",
                    reason = "Notificação duplicada ou reenviada dentro da janela de 60s.",
                )
                return logId to null
            }

            val normalizedContent = normalizeForMatch("$rawTitle $rawText")

            val securityHit = SECURITY_BLACKLIST.firstOrNull { normalizedContent.contains(it) }
            if (securityHit != null) {
                val logId = db.insertNotificationLog(
                    packageName = originalPackageName,
                    resolvedPackageName = resolvedPackage,
                    title = rawTitle,
                    text = "[Ocultado por segurança - 2FA/Senha]",
                    postTime = postTime,
                    status = "IGNORED_SECURITY",
                    reason = "Bloqueada pelo filtro de segurança (termo: '$securityHit').",
                )
                return logId to null
            }

            val declinedHit = DECLINED_BLACKLIST.firstOrNull { normalizedContent.contains(it) }
            if (declinedHit != null) {
                val logId = db.insertNotificationLog(
                    packageName = originalPackageName,
                    resolvedPackageName = resolvedPackage,
                    title = rawTitle,
                    text = rawText,
                    postTime = postTime,
                    status = "IGNORED_DECLINED",
                    reason = "Transação recusada/agendada/lembrete (termo: '$declinedHit').",
                )
                return logId to null
            }

            val promoHit = PROMOTIONAL_BLACKLIST.firstOrNull { normalizedContent.contains(it) }
            if (promoHit != null) {
                val logId = db.insertNotificationLog(
                    packageName = originalPackageName,
                    resolvedPackageName = resolvedPackage,
                    title = rawTitle,
                    text = rawText,
                    postTime = postTime,
                    status = "IGNORED_PROMO",
                    reason = "Notificação promocional ou fatura fechada (termo: '$promoHit').",
                )
                return logId to null
            }

            // Persiste primeiro na fila durável e nos logs para nunca perder notificações em segundo plano
            val logId = db.insertNotificationLog(
                packageName = originalPackageName,
                resolvedPackageName = resolvedPackage,
                title = rawTitle,
                text = rawText,
                postTime = postTime,
                status = "QUEUED_FOR_PARSE",
                reason = if (isSimulated) {
                    "Simulação adicionada à fila para processamento."
                } else {
                    "Capturada pelo serviço Android e enfileirada para o parser."
                },
            )

            val queueId = db.enqueuePendingNotification(
                packageName = resolvedPackage,
                originalPackageName = originalPackageName,
                title = rawTitle,
                text = rawText,
                postTime = postTime,
                notificationKey = notificationKey,
                logId = if (logId > 0) logId else null,
            )

            val sentToJs = NotificationModule.sendEventToJS(
                packageName = resolvedPackage,
                title = rawTitle,
                text = rawText,
                postTime = postTime,
                queueId = queueId,
                logId = logId,
            )

            if (!sentToJs && logId > 0) {
                db.updateNotificationLog(
                    logId = logId,
                    status = "QUEUED_BACKGROUND",
                    reason = "App em segundo plano ou inicializando; salva na fila local para processar ao abrir.",
                    parsedSummary = null,
                )
            }

            Log.i(TAG, "Notificação enfileirada (queueId=$queueId, logId=$logId, sentToJs=$sentToJs): pkg=$resolvedPackage")
            return logId to queueId
        }
    }

    override fun onCreate() {
        super.onCreate()
        loadActivePackages(applicationContext)
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        isConnected = true
        lastConnectedAt = System.currentTimeMillis()
        val loaded = loadActivePackages(applicationContext)
        Log.i(TAG, "NotificationService conectado e ativo. Pacotes autorizados (${loaded.size}): $loaded")
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        isConnected = false
        Log.w(TAG, "NotificationService desconectado pelo sistema. Solicitando rebind...")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                requestRebind(ComponentName(this, NotificationService::class.java))
            } catch (e: Exception) {
                Log.e(TAG, "Falha ao solicitar requestRebind: ${e.message}", e)
            }
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        try {
            val originalPackageName = sbn.packageName ?: return
            if (originalPackageName == applicationContext.packageName) {
                return
            }

            val notification = sbn.notification ?: return
            val (rawTitle, rawText) = extractTitleAndText(notification)

            if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) {
                val active = loadActivePackages(applicationContext)
                if (active.contains(originalPackageName)) {
                    AppDatabaseHelper.getInstance(applicationContext).insertNotificationLog(
                        packageName = originalPackageName,
                        resolvedPackageName = originalPackageName,
                        title = rawTitle.ifBlank { "(Resumo de grupo)" },
                        text = rawText,
                        postTime = sbn.postTime,
                        status = "IGNORED_GROUP_SUMMARY",
                        reason = "Notificação de resumo de grupo (FLAG_GROUP_SUMMARY) ignorada para evitar duplicidade.",
                    )
                }
                return
            }

            if (sbn.isOngoing) {
                val active = loadActivePackages(applicationContext)
                if (active.contains(originalPackageName)) {
                    AppDatabaseHelper.getInstance(applicationContext).insertNotificationLog(
                        packageName = originalPackageName,
                        resolvedPackageName = originalPackageName,
                        title = rawTitle.ifBlank { "(Notificação contínua)" },
                        text = rawText,
                        postTime = sbn.postTime,
                        status = "IGNORED_ONGOING",
                        reason = "Notificação contínua (isOngoing) ignorada.",
                    )
                }
                return
            }

            Log.d(TAG, "Notificação interceptada: pkg=$originalPackageName, tag=${sbn.tag}, title=$rawTitle")
            processIncomingNotification(
                context = applicationContext,
                originalPackageName = originalPackageName,
                rawTitle = rawTitle,
                rawText = rawText,
                postTime = sbn.postTime,
                tag = sbn.tag,
                notificationKey = sbn.key,
                isSimulated = false,
            )
        } catch (t: Throwable) {
            Log.e(TAG, "Erro inesperado ao processar StatusBarNotification: ${t.message}", t)
        }
    }
}
