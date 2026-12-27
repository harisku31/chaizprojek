# Keep WebView and JavascriptInterface rules minimal and safe
-keepattributes *Annotation*
-keepclassmembers class com.chaizstore.admin.MainActivity$ChaizAdminBridge {
    @android.webkit.JavascriptInterface <methods>;
}
