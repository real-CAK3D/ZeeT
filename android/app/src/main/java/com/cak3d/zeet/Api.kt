package com.cak3d.zeet

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Calls ZeeT's database functions from the Android app's own parts (ZeeT Net, Gang map in the background).
 *  Uses the public app key, like the website; each feature proves who it is with its own key. */
object Api {
  private const val SB = "https://rmshsswlodfvdffnlqdy.supabase.co/rest/v1/rpc/"
  private const val ANON = "sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU" // publishable key, same one the website uses

  fun rpc(fn: String, body: JSONObject): String {
    val c = URL(SB + fn).openConnection() as HttpURLConnection
    c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 15000; c.readTimeout = 20000
    c.setRequestProperty("apikey", ANON); c.setRequestProperty("Authorization", "Bearer $ANON"); c.setRequestProperty("Content-Type", "application/json")
    c.outputStream.use { it.write(body.toString().toByteArray()) }
    if (c.responseCode !in 200..299) throw Exception((c.errorStream?.bufferedReader()?.readText() ?: "").let { Regex("\"message\":\"([^\"]+)").find(it)?.groupValues?.get(1) ?: "Couldn't reach ZeeT" })
    return c.inputStream.bufferedReader().readText()
  }
}
