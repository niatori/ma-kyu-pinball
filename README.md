# 魔球ピンボール

ブラウザーで遊べる静的サイトです。ビルド手順や追加の依存関係はありません。

## GitHub Pagesで公開する

1. GitHubで新しいリポジトリを作成します。
2. このフォルダー内のファイルをリポジトリのルートにアップロードして、`main`（または`master`）ブランチへプッシュします。
3. GitHubリポジトリの **Settings → Pages → Build and deployment** で、ソースに **GitHub Actions** を選択します。
4. **Actions** タブで `Deploy static site to GitHub Pages` が完了するのを待ちます。
5. **Settings → Pages** に表示されるURLからゲームを開けます。

`main` または `master` へのプッシュ後は、ワークフローが自動で再公開します。Actionsタブから手動実行することもできます。
