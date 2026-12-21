// Google Analytics(gtag.js)の初期化。
// CSP で script-src から 'unsafe-inline' を外すため、index.html のインラインスクリプトから外部ファイルに移した。
window.dataLayer = window.dataLayer || []
function gtag() {
  window.dataLayer.push(arguments)
}
gtag('js', new Date())
gtag('config', 'G-TEGM2DZ13J')
