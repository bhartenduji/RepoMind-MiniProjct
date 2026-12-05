package dev.repomind.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.os.Build;
import android.net.Uri;
import android.webkit.*;

public final class MainActivity extends Activity {
    private WebView workspace;
    private static final String START = "https://repomind-demo-anubhav.eastus.cloudapp.azure.com/";

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        workspace = new WebView(this);
        setContentView(workspace);
        if (Build.VERSION.SDK_INT >= 35) {
            workspace.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }
        WebSettings settings = workspace.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(true);
        workspace.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !"https".equals(Uri.parse(url).getScheme());
            }
            @Override public void onPageFinished(WebView view, String url) {
                CookieManager.getInstance().flush();
                if (!url.startsWith(START)) return;
                view.evaluateJavascript("(function(){if(window.rmSaveInstalled)return;window.rmSaveInstalled=true;const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(!this.download||!this.href.startsWith('blob:'))return click.call(this);const name=this.download;fetch(this.href).then(r=>r.blob()).then(b=>{const f=new FileReader();f.onload=()=>prompt('RepoMindExport:'+name,String(f.result).split(',')[1]);f.readAsDataURL(b);});};})();", null);
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame() && !isFinishing()) new AlertDialog.Builder(MainActivity.this)
                    .setTitle("Cannot connect to RepoMind").setMessage("Check your internet connection.")
                    .setPositiveButton("Retry",(dialog,id)->view.loadUrl(req.getUrl().toString()))
                    .setNegativeButton("Close",(dialog,id)->finish()).show();
            }
        });
        workspace.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsPrompt(WebView view,String url,String message,String data,JsPromptResult result) {
                if (!url.startsWith(START) || !message.startsWith("RepoMindExport:") || view.getUrl()==null || !view.getUrl().startsWith(START))
                    return super.onJsPrompt(view,url,message,data,result);
                String name=message.substring(15).replaceAll("[^a-zA-Z0-9._-]","_");
                if (!name.matches(".+\\.(pdf|json|md)")) { result.cancel(); return true; }
                pendingName=name;
                pendingBytes=android.util.Base64.decode(data,android.util.Base64.DEFAULT);
                android.content.Intent save=new android.content.Intent(android.content.Intent.ACTION_CREATE_DOCUMENT);
                save.addCategory(android.content.Intent.CATEGORY_OPENABLE);
                save.setType(name.endsWith(".pdf")?"application/pdf":name.endsWith(".json")?"application/json":"text/markdown");
                save.putExtra(android.content.Intent.EXTRA_TITLE,name);
                startActivityForResult(save,1);
                result.confirm();
                return true;
            }
        });
        if(saved==null || workspace.restoreState(saved)==null) workspace.loadUrl(START);
    }
    private String pendingName;
    private byte[] pendingBytes;
    @Override protected void onActivityResult(int request,int result,android.content.Intent data) {
        super.onActivityResult(request,result,data);
        if(request!=1)return;
        if(result==RESULT_OK && data!=null && data.getData()!=null && pendingBytes!=null) {
            try(java.io.OutputStream out=getContentResolver().openOutputStream(data.getData())) {
                out.write(pendingBytes);
                android.widget.Toast.makeText(this,"Saved "+pendingName,0).show();
            } catch(java.io.IOException e) { android.widget.Toast.makeText(this,"Unable to save report",1).show(); }
        }
        pendingBytes=null;
    }
    @Override public void onBackPressed(){if(workspace.canGoBack())workspace.goBack();else super.onBackPressed();}
    @Override protected void onSaveInstanceState(Bundle saved){super.onSaveInstanceState(saved);workspace.saveState(saved);}
}
