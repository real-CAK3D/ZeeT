package com.cak3d.zeet.drop

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.text.format.DateUtils
import android.view.View
import android.widget.RemoteViews
import com.cak3d.zeet.R
import org.json.JSONArray
import org.json.JSONObject
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Locale

/** The other home screen widgets: Chats (newest room messages), My stats, Who's on (gang online) and Shortcuts.
 *  They all use the same widget key as Drops (one link per phone) and one request fetches everything. */
object Widgets {
  private const val SITE = "https://zeetchat.vercel.app"
  private val kinds = listOf(
    "drop" to DropWidget::class.java, "chat" to ChatWidget::class.java, "stats" to StatsWidget::class.java,
    "gang" to GangWidget::class.java, "quick" to QuickWidget::class.java)

  /** which ZeeT widgets are on the home screen (sent to the server so it only wakes phones that show Chats) */
  fun placed(c: Context): List<String> {
    val m = AppWidgetManager.getInstance(c)
    return kinds.filter { m.getAppWidgetIds(ComponentName(c, it.second)).isNotEmpty() }.map { it.first }
  }

  fun refreshAsync(c: Context, p: BroadcastReceiver.PendingResult?) {
    renderAll(c)
    Thread { try { Drops.refresh(c) } finally { p?.finish() } }.start()
  }

  fun renderAll(c: Context) {
    Drops.render(c)
    renderChat(c); renderStats(c); renderGang(c); renderQuick(c)
  }

  private fun open(c: Context, path: String, req: Int): PendingIntent =
    PendingIntent.getActivity(c, req,
      Intent(Intent.ACTION_VIEW, Uri.parse(SITE + path)).setPackage(c.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  private fun ids(c: Context, k: Class<*>) = AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, k))
  private fun linked(c: Context) = Drops.prefs(c).getString("key", null) != null
  private fun data(c: Context, k: String): String? = Drops.prefs(c).getString("w_$k", null)
  private const val UNLINKED = "Tap to link your widgets in ZeeT\n(Gang → Drops → Set up my widgets)"
  private fun num(n: Number) = NumberFormat.getIntegerInstance().format(n)

  private fun ago(at: String): String = try {
    val t = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US).apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }.parse(at.take(19))!!.time
    DateUtils.getRelativeTimeSpanString(t, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS, DateUtils.FORMAT_ABBREV_RELATIVE).toString()
  } catch (_: Exception) { "" }

  private val chatRows = intArrayOf(R.id.chat_r1, R.id.chat_r2, R.id.chat_r3, R.id.chat_r4)
  fun renderChat(c: Context) {
    val ids = ids(c, ChatWidget::class.java); if (ids.isEmpty()) return
    val v = RemoteViews(c.packageName, R.layout.chat_widget)
    v.setOnClickPendingIntent(R.id.w_root, open(c, "/?go=chats", 20))
    val rows = data(c, "chat")?.let { runCatching { JSONArray(it) }.getOrNull() }
    val empty = when { !linked(c) -> UNLINKED; rows == null -> "Loading your chats…"; rows.length() == 0 -> "No messages yet.\nJump in a room with your gang."; else -> null }
    v.setViewVisibility(R.id.w_empty, if (empty != null) View.VISIBLE else View.GONE)
    if (empty != null) v.setTextViewText(R.id.w_empty, empty)
    for ((i, id) in chatRows.withIndex()) {
      val r = rows?.optJSONObject(i)
      if (empty != null || r == null) { v.setViewVisibility(id, View.GONE); continue }
      v.setViewVisibility(id, View.VISIBLE)
      v.setTextViewText(id, android.text.Html.fromHtml("<b>${esc(r.optString("name"))}</b> <font color='#a78bca'>· ${esc(r.optString("room"))} · ${ago(r.optString("at"))}</font><br>${esc(r.optString("text"))}", 0))
      val code = r.optString("code")
      if (code.isNotEmpty()) v.setOnClickPendingIntent(id, open(c, "/j/$code", 21 + i))
    }
    AppWidgetManager.getInstance(c).updateAppWidget(ids, v)
  }

  fun renderStats(c: Context) {
    val ids = ids(c, StatsWidget::class.java); if (ids.isEmpty()) return
    val v = RemoteViews(c.packageName, R.layout.stats_widget)
    val s = data(c, "stats")?.let { runCatching { JSONObject(it) }.getOrNull() }
    v.setOnClickPendingIntent(R.id.w_root, open(c, "/?go=progress", 30))
    if (!linked(c) || s == null) {
      v.setViewVisibility(R.id.st_box, View.GONE); v.setViewVisibility(R.id.w_empty, View.VISIBLE)
      v.setTextViewText(R.id.w_empty, if (!linked(c)) UNLINKED else "Loading your stats…")
    } else {
      v.setViewVisibility(R.id.st_box, View.VISIBLE); v.setViewVisibility(R.id.w_empty, View.GONE)
      val lvl = s.optInt("level", 1); val xp = s.optInt("xp")
      val lo = (lvl - 1) * (lvl - 1) * 10; val hi = lvl * lvl * 10 // level = floor(sqrt(xp / 10)) + 1
      val streak = s.optInt("streak")
      v.setTextViewText(R.id.st_head, "Lvl $lvl" + if (streak > 0) " · $streak day streak" else "")
      v.setTextViewText(R.id.st_aura, num(s.optLong("aura")))
      v.setProgressBar(R.id.st_bar, 100, (((xp - lo) * 100.0) / (hi - lo)).toInt().coerceIn(0, 100), false)
      v.setTextViewText(R.id.st_more, "${num(s.optLong("zp"))} ZeeT Points · ${num(s.optDouble("zc").toLong())} ZeeTCoin")
      v.setViewVisibility(R.id.st_daily, if (s.optBoolean("daily")) View.VISIBLE else View.GONE)
      if (s.optBoolean("daily")) v.setOnClickPendingIntent(R.id.st_daily, open(c, "/?go=home", 31))
    }
    AppWidgetManager.getInstance(c).updateAppWidget(ids, v)
  }

  private val gangRows = intArrayOf(R.id.gang_r1, R.id.gang_r2, R.id.gang_r3, R.id.gang_r4)
  fun renderGang(c: Context) {
    val ids = ids(c, GangWidget::class.java); if (ids.isEmpty()) return
    val v = RemoteViews(c.packageName, R.layout.gang_widget)
    v.setOnClickPendingIntent(R.id.w_root, open(c, "/?go=friends", 40))
    val g = data(c, "gang")?.let { runCatching { JSONObject(it) }.getOrNull() }
    val on = g?.optJSONArray("online") ?: JSONArray()
    v.setTextViewText(R.id.gang_count, if (g == null) "" else "${on.length()} of ${g.optInt("total")}")
    val empty = when { !linked(c) -> UNLINKED; g == null -> "Loading your gang…"; g.optInt("total") == 0 -> "No gang yet.\nAdd your friends in ZeeT."; on.length() == 0 -> "Nobody's on right now."; else -> null }
    v.setViewVisibility(R.id.w_empty, if (empty != null) View.VISIBLE else View.GONE)
    if (empty != null) v.setTextViewText(R.id.w_empty, empty)
    for ((i, id) in gangRows.withIndex()) {
      val r = if (empty == null) on.optJSONObject(i) else null
      if (r == null) { v.setViewVisibility(id, View.GONE); continue }
      v.setViewVisibility(id, View.VISIBLE)
      v.setTextViewText(id, android.text.Html.fromHtml("<font color='#4ade80'>●</font> <b>${esc(r.optString("name"))}</b> <font color='#a78bca'>${esc(r.optString("doing"))}</font>", 0))
    }
    AppWidgetManager.getInstance(c).updateAppWidget(ids, v)
  }

  fun renderQuick(c: Context) {
    val ids = ids(c, QuickWidget::class.java); if (ids.isEmpty()) return
    val v = RemoteViews(c.packageName, R.layout.quick_widget)
    v.setOnClickPendingIntent(R.id.q_draw, open(c, "/?draw=1", 50))
    v.setOnClickPendingIntent(R.id.q_chat, open(c, "/?go=chats", 51))
    v.setOnClickPendingIntent(R.id.q_gang, open(c, "/?go=friends", 52))
    v.setOnClickPendingIntent(R.id.q_drops, open(c, "/?drops=1", 53))
    AppWidgetManager.getInstance(c).updateAppWidget(ids, v)
  }

  private fun esc(s: String) = android.text.TextUtils.htmlEncode(s)
}

abstract class ZeetWidget : AppWidgetProvider() {
  override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) = Widgets.refreshAsync(c, goAsync())
  // first one placed: tell the server right away (so a Chats widget starts getting woken up)
  override fun onEnabled(c: Context) = Widgets.refreshAsync(c, goAsync())
}
class ChatWidget : ZeetWidget()
class StatsWidget : ZeetWidget()
class GangWidget : ZeetWidget()
class QuickWidget : ZeetWidget() {
  override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) = Widgets.renderQuick(c)
  override fun onEnabled(c: Context) {}
}
