package com.screenmegaphone.ledbanner;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.ProviderInfo;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;

import java.io.File;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * 在「日月記得」按了「LED 展示」、但當時還沒安裝（或版本太舊）的人：
 * 裝好或更新後第一次打開時，向手機上的日月記得取回那段文字。
 * 每次安裝／更新只問一次；沒裝日月記得、或沒有等待中的文字時，什麼都不會發生。
 */
final class WaitingText {
    private static final String TAG = "WaitingText";
    private static final long RECENT_MS = 24 * 60 * 60 * 1000L;
    /** 對方沒有回應時不可以卡住第一個畫面 */
    private static final long WAIT_MS = 1500;

    private WaitingText() {}

    /** 沒有文字時回傳 null。 */
    static String take(Context activity) {
        final Context ctx = activity.getApplicationContext();
        try {
            PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            // 檔名帶更新時間；放在不會被系統備份帶走的資料夾
            File done = new File(ctx.getNoBackupFilesDir(), "waiting_text_" + info.lastUpdateTime);
            if (done.exists()) return null;
            File[] old = ctx.getNoBackupFilesDir().listFiles((dir, name) -> name.startsWith("waiting_text_"));
            if (old != null) for (File f : old) f.delete();
            if (!done.createNewFile()) return null;
            long age = System.currentTimeMillis() - info.lastUpdateTime;
            if (age < 0 || age > RECENT_MS) return null;
        } catch (Exception e) {
            Log.w(TAG, "skipped: " + e.getMessage());
            return null;
        }
        String text = BuildConfig.DEBUG ? ask(ctx, "com.edenyang.solumemo.debug") : null;
        return text != null ? text : ask(ctx, "com.edenyang.solumemo");
    }

    private static String ask(final Context ctx, String app) {
        final String authority = app + ".led";
        ProviderInfo provider = ctx.getPackageManager().resolveContentProvider(authority, 0);
        if (provider == null || !app.equals(provider.packageName)) return null;
        final String[] text = new String[1];
        final CountDownLatch ready = new CountDownLatch(1);
        new Thread(() -> {
            try {
                Bundle b = ctx.getContentResolver().call(Uri.parse("content://" + authority), "take", null, null);
                if (b != null) text[0] = b.getString("text");
            } catch (Exception e) {
                Log.w(TAG, "no text: " + e.getMessage());
            } finally {
                ready.countDown();
            }
        }).start();
        try {
            return ready.await(WAIT_MS, TimeUnit.MILLISECONDS) ? text[0] : null;
        } catch (InterruptedException e) {
            return null;
        }
    }
}
