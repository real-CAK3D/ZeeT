package com.cak3d.zeet.drop

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import com.cak3d.zeet.Api
import com.google.android.gms.tasks.Tasks
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** Opened from ZeeT (zeetdrop://open?c=one-time-code): links this phone's Drops widget and offers to add it to the home screen. */
class DropActivity : Activity() {
  private val BG = Color.parseColor("#0d0716"); private val CARD = Color.parseColor("#1b1030"); private val SUB = Color.parseColor("#b8a6d9"); private val ACCENT = Color.parseColor("#c026d3"); private val GOOD = Color.parseColor("#34d399")
  private lateinit var root: LinearLayout
  private var msg: String? = null
  private var busy = false

  override fun onCreate(s: Bundle?) {
    super.onCreate(s)
    window.statusBarColor = BG; window.navigationBarColor = BG
    root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(BG); setPadding(dp(20), dp(56), dp(20), dp(20)) }
    setContentView(root)
    handle(intent)
  }

  override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); handle(i) }

  private fun handle(i: Intent?) {
    val code = i?.data?.getQueryParameter("c")
    if (code != null && !busy) {
      busy = true; msg = "Linking your widget…"
      Thread {
        val err = try {
          val fcm = try { Tasks.await(FirebaseMessaging.getInstance().token, 20, TimeUnit.SECONDS) } catch (_: Exception) { "" }
          val key = Api.rpc("zt_drop_redeem", JSONObject().put("p_code", code).put("p_fcm", fcm)).trim().trim('"')
          Drops.prefs(this).edit().putString("key", key).remove("id").apply()
          Drops.refresh(this)
          if (fcm.isEmpty()) "Linked, but this phone couldn't sign up for instant updates. Drops still show when you open ZeeT." else null
        } catch (e: Exception) { e.message ?: "No internet. Try again when you're online." }
        runOnUiThread { busy = false; msg = err; render() }
      }.start()
    }
    render()
  }

  private fun widgetCount() = AppWidgetManager.getInstance(this).getAppWidgetIds(ComponentName(this, DropWidget::class.java)).size

  private fun pin() {
    val m = AppWidgetManager.getInstance(this)
    if (Build.VERSION.SDK_INT >= 26 && m.isRequestPinAppWidgetSupported) m.requestPinAppWidget(ComponentName(this, DropWidget::class.java), null, null)
    else { msg = "Long-press an empty spot on your home screen, tap Widgets, then find ZeeT."; render() }
  }

  private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
  private fun t(s: String, size: Float, c: Int = Color.WHITE, bold: Boolean = false) = TextView(this).apply { text = s; textSize = size; setTextColor(c); if (bold) typeface = Typeface.DEFAULT_BOLD; setLineSpacing(0f, 1.15f); setPadding(0, dp(6), 0, dp(6)) }
  private fun btn(s: String, primary: Boolean, go: () -> Unit) = Button(this).apply {
    text = s; isAllCaps = false; textSize = 15f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD; stateListAnimator = null
    background = GradientDrawable().apply { setColor(if (primary) ACCENT else CARD); cornerRadius = dp(999).toFloat() }
    setPadding(dp(18), dp(10), dp(18), dp(10)); setOnClickListener { go() }
    layoutParams = LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(14) }
  }

  private fun backToZeet() {
    packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) }
    finish()
  }

  override fun onResume() { super.onResume(); render() }

  private fun render() {
    root.removeAllViews()
    val linked = Drops.prefs(this).getString("key", null) != null
    root.addView(t("Drops widget", 28f, bold = true))
    root.addView(t(if (busy) "Linking…" else if (linked) "Linked. Drops from your gang land on your home screen the second they send them." else "Not linked yet. Open Gang → Drops in ZeeT and tap Set up my widget.", 16f, if (linked && !busy) GOOD else SUB))
    msg?.let { if (!busy) root.addView(t(it, 14f, SUB)) }
    if (linked && !busy) {
      val n = widgetCount()
      root.addView(t(if (n > 0) "You have $n ZeeT widget${if (n == 1) "" else "s"} on your home screen." else "Now put the widget on your home screen:", 14f, SUB))
      root.addView(btn(if (n > 0) "Add another widget" else "Add widget to home screen", n == 0) { pin() })
      root.addView(btn("Unlink this phone", false) {
        val key = Drops.prefs(this).getString("key", null)
        Drops.prefs(this).edit().clear().apply()
        Thread { try { if (key != null) Api.rpc("zt_drop_unlink", JSONObject().put("p_key", key)) } catch (_: Exception) {}; Drops.render(this) }.start()
        msg = "Unlinked. Your widget stops showing drops."; render()
      })
    }
    root.addView(t("Only your gang can drop on you. Turn drops off any time in ZeeT under Gang → Drops.", 13f, SUB))
    root.addView(btn("Back to ZeeT", false) { backToZeet() })
  }
}
