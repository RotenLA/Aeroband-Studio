# Use a build-local JUCE copy: shipped official SDK files remain untouched.
set(AB_JUCE "${CMAKE_CURRENT_BINARY_DIR}/zoom-locked-sdk/JUCE")
file(COPY "${CMAKE_CURRENT_SOURCE_DIR}/third_party/JUCE" DESTINATION "${CMAKE_CURRENT_BINARY_DIR}/zoom-locked-sdk")
set(AB_WEBVIEW "${AB_JUCE}/modules/juce_gui_extra/native/juce_WebBrowserComponent_windows.cpp")
file(READ "${AB_WEBVIEW}" AB_SOURCE)
set(AB_ANCHOR "controller->get_CoreWebView2 (weakThis->webView.resetAndGetPointerAddress());")
string(FIND "${AB_SOURCE}" "${AB_ANCHOR}" AB_FOUND)
if(AB_FOUND EQUAL -1)
  message(FATAL_ERROR "WebView2 zoom anchor changed; review lock-zoom.cmake before building")
endif()
string(REPLACE "${AB_ANCHOR}" "${AB_ANCHOR}
                                controller->put_ZoomFactor (1.0);
                                ComSmartPtr<ICoreWebView2Settings> abSettings;
                                if (weakThis->webView != nullptr && SUCCEEDED (weakThis->webView->get_Settings (abSettings.resetAndGetPointerAddress())))
                                    abSettings->put_IsZoomControlEnabled (FALSE);" AB_SOURCE "${AB_SOURCE}")
file(WRITE "${AB_WEBVIEW}" "${AB_SOURCE}")