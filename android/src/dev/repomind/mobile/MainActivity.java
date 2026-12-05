package dev.repomind.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.TextView;

public final class MainActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("https://repomind-demo-anubhav.eastus.cloudapp.azure.com/"));
        Bundle options = new Bundle();
        options.putBinder("android.support.customtabs.extra.SESSION", null);
        open.putExtras(options);
        open.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", 0xfffaf3e9);
        try {
            startActivity(open);
            finish();
        } catch (ActivityNotFoundException missingBrowser) {
            TextView message = new TextView(this);
            message.setText("Install an HTTPS-capable browser, then reopen RepoMind.");
            setContentView(message);
        }
    }
}
