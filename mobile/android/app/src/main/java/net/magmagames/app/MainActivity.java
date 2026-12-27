package net.magmagames.app;
import android.app.*;
import android.os.Bundle;
import android.content.*;
import android.net.Uri;
import android.graphics.Color;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.net.URI;

public class MainActivity extends Activity {
    private WebView web;
    private String origin="";
    private boolean allowed(String value){
        try {
            URI u=new URI(value), base=new URI(origin);
            return "https".equals(u.getScheme()) && u.getUserInfo()==null &&
                    base.getHost().equalsIgnoreCase(u.getHost()) && base.getPort()==u.getPort();
        } catch(Exception e){return false;}
    }
    private void configure(){
        EditText input=new EditText(this);
        input.setSingleLine(true); input.setHint("https://games.example.org");
        input.setText(origin); input.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);
        new AlertDialog.Builder(this).setTitle("MAGMA GAMES · Server").setMessage("HTTPS-Adresse des MAGMA-GAMES-Servers eingeben.").setView(input)
            .setPositiveButton("Verbinden",(d,w)->{
                try {URI u=new URI(input.getText().toString().trim());
                    if(!"https".equals(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null||u.getQuery()!=null||u.getFragment()!=null||!(u.getPath()==null||u.getPath().isEmpty()||"/".equals(u.getPath())))throw new Exception();
                    origin="https://"+u.getAuthority(); getPreferences(0).edit().putString("origin",origin).apply();web.loadUrl(origin);
                }catch(Exception e){Toast.makeText(this,"Ungültige HTTPS-Adresse",Toast.LENGTH_LONG).show();configure();}
            }).setNegativeButton("Abbrechen",null).show();
    }
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);layout.setBackgroundColor(Color.rgb(16,14,19));
        Button switcher=new Button(this);switcher.setText("MAGMA GAMES · Server wechseln");switcher.setOnClickListener(v->configure());layout.addView(switcher);
        web=new WebView(this);web.setBackgroundColor(Color.rgb(16,14,19));WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return !allowed(r.getUrl().toString());}});
        web.setDownloadListener((url,ua,cd,mime,length)->{if(!allowed(url)||!Uri.parse(url).getPath().matches("/api/download/[a-f0-9]{32}"))return;
            new AlertDialog.Builder(this).setTitle("Download öffnen").setMessage("Der Download wird im Browser gestartet. Installationen erfolgen nur auf ausdrückliche Nutzeraktion.").setPositiveButton("Browser öffnen",(d,w)->startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)))).setNegativeButton("Abbrechen",null).show();});
        web.setWebChromeClient(new WebChromeClient(){@Override public void onPermissionRequest(PermissionRequest r){r.deny();}});
        layout.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(layout);
        origin=getPreferences(0).getString("origin","");if(origin.isEmpty())configure();else web.loadUrl(origin);
    }
    @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
}
