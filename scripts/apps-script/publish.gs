// スプレッドシートに「サイト」メニューを追加し、「サイトに反映」で GitHub Actions(deploy.yml)を起動する。
// 反映には約2分かかる。データに問題があれば Actions の検証で止まり、公開中のサイトはそのまま残る。
//
// 設置手順(scripts/README.md「シートからの反映」も参照)
//   1. スプレッドシートの「拡張機能」→「Apps Script」を開き、このファイルの内容を貼り付けて保存する
//   2. 「プロジェクトの設定」→「スクリプト プロパティ」に GITHUB_TOKEN を追加する
//      値は GitHub の fine-grained personal access token:
//        Repository access: Only select repositories → minatono-toha/kan-tag-manager
//        Permissions:       Actions → Read and write(これ以外の権限は付けない)
//   3. シートを開き直すと「サイト」メニューが出る。初回だけ Google の承認画面が出る

const REPO = 'minatono-toha/kan-tag-manager'
const WORKFLOW = 'deploy.yml'
const BRANCH = 'main'

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('サイト')
    .addItem('サイトに反映', 'publishToSite')
    .addItem('反映の状況を見る', 'openActions')
    .addToUi()
}

function publishToSite() {
  const ui = SpreadsheetApp.getUi()
  const ok = ui.alert(
    'サイトに反映',
    'シートの内容をサイトに反映します(約2分)。よろしいですか？',
    ui.ButtonSet.OK_CANCEL,
  )
  if (ok !== ui.Button.OK) return

  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN')
  if (!token) {
    ui.alert('スクリプト プロパティに GITHUB_TOKEN が設定されていません。')
    return
  }

  // 編集中のセルの内容を確定させてから起動する
  SpreadsheetApp.flush()

  const res = UrlFetchApp.fetch(
    `https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,
    {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      payload: JSON.stringify({ ref: BRANCH }),
      muteHttpExceptions: true,
    },
  )

  if (res.getResponseCode() === 204) {
    ui.alert('反映を開始しました。「サイト」→「反映の状況を見る」で進み具合を確認できます。')
  } else {
    ui.alert(`反映を開始できませんでした(HTTP ${res.getResponseCode()})。\n${res.getContentText().slice(0, 300)}`)
  }
}

function openActions() {
  const url = `https://github.com/${REPO}/actions/workflows/${WORKFLOW}`
  const html = HtmlService.createHtmlOutput(
    `<p><a href="${url}" target="_blank" rel="noopener">GitHub Actions の実行結果を開く</a></p>` +
      '<p>緑のチェックが付けば反映完了です。赤い×の場合は、実行結果の画面に検証エラーの内容が出ます。</p>',
  )
    .setWidth(360)
    .setHeight(140)
  SpreadsheetApp.getUi().showModalDialog(html, '反映の状況')
}
