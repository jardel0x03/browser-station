// Workstation language only. Never translate web content or user-provided names.
globalThis.StationLocale=(()=>{
  // Columns follow languages: English, Japanese, Simplified Chinese.
  const messages={
    'shareLink':['Share link','リンクを共有','分享链接'],
    'viewOnly':['View only','閲覧のみ','仅观看'],
    'shareHelp':['Anyone with the link can watch this entire tab, including pop-ups. No audio or controls.','リンクを知っている人はポップアップを含むタブ全体を閲覧できます。音声や操作は含まれません。','持有链接的人可以查看整个标签画面，包括弹窗。仅限观看，无声音和操作权限。'],
    'shareMinutes':['Duration in minutes (1–1440)','有効期間（1～1440 分）','有效期（分钟，1–1440）'],
    'revokeShare':['Revoke link','共有を停止','撤销分享'],
    'copyLink':['Copy link','リンクをコピー','复制链接'],
    'copied':['Copied','コピーしました','已复制'],
    'replaceHelp':['Replacing the link disconnects current viewers.','再発行すると現在の閲覧者は切断されます。','重新生成链接后，当前观看者将断开连接。'],
    'localLink':['Local link only. Open the workspace using its LAN address to share across devices.','この端末専用のリンクです。他の端末と共有するには LAN アドレスでワークスペースを開いてください。','此链接仅限本机访问。跨设备分享请通过局域网地址打开工作台。'],
    'createLink':['Create link','リンクを作成','生成链接'],
    'replaceLink':['Replace link','リンクを再発行','重新生成'],
    'expires':['Expires','有効期限','到期时间'],
    'linkExpired':['This link has expired or is no longer available.','このリンクは期限切れか無効です。','分享已过期或失效'],
    'unsupportedVideo':['This browser cannot play the video stream.','このブラウザーでは動画を再生できません。','浏览器不支持视频播放'],
    'invalidDuration':['Choose 1 to 1440 whole minutes.','1～1440 分の整数を入力してください。','有效期必须为 1 到 1440 分钟'],
    'copyManually':['Select and copy the link manually.','リンクを手動でコピーしてください。','请手动复制链接'],
    'theme':['Theme','テーマ','主题'],
    'contrast':['High contrast','ハイコントラスト','高对比度'],
    'purple':['Purple & white','パープル＆ホワイト','紫白'],
    'pink':['Pink & white','ピンク＆ホワイト','粉白'],
    'dark':['Dark','ダーク','暗色'],
    'language':['Language','言語','语言'],
    'loginTitle':['Sign in · Browser Station','ログイン · Browser Station','登录 · Browser Station'],
    'signIn':['Sign in','ログイン','登录'],
    'signOut':['Sign out','ログアウト','退出登录'],
    'loginHelp':['Sign in with your administrator account','管理者アカウントでログイン','使用管理员账号登录'],
    'adminUser':['Admin username','管理者アカウント','管理员账号'],
    'username':['Username','ユーザー名','账号'],
    'password':['Password','パスワード','密码'],
    'passwordHint':['Enter your password','パスワードを入力','输入密码'],
    'invalidCredentials':['Incorrect username or password.','ユーザー名またはパスワードが違います。','账号或密码错误'],
    'loginLimit':['Too many attempts. Try again in a minute.','試行回数が多すぎます。1 分後に再試行してください。','登录尝试过多，请稍后再试'],
    'signInAgain':['Please sign in again.','もう一度ログインしてください。','请重新登录'],
    'browser':['Browser','ブラウザー','浏览器'],
    'version':['Version','バージョン','版本'],
    'groupProfile':['Group profile','グループ設定','分组配置'],
    'title':['Title','タイトル','标题'],
    'optional':['Optional','任意','可选'],
    'tabLimit':['Browser tab limit reached','タブ数の上限に達しました','已达到浏览器数量上限'],
    'host':['Host','ホスト','主机'],
    'memory':['Memory','メモリ','内存'],
    'tabs':['Tabs','タブ','标签'],
    'automatic':['Automatic','自動生成','自动生成'],
    'startup':['Startup','起動方法','启动方式'],
    'autoStart':['Auto start','自動起動','自动启动'],
    'manualStart':['Manual start','手動起動','手动启动'],
    'disableAutoStart':['Disable auto start','自動起動をオフ','关闭自动启动'],
    'enableAutoStart':['Enable auto start','自動起動をオン','开启自动启动'],
    'sleep':['Sleep','スリープ','睡眠'],
    'wake':['Wake','再開','唤醒'],
    'restart':['Restart','再起動','重新启动'],
    'tabNotRunning':['Tab is not running','タブは停止中です','标签未运行'],
    'tabClosed':['Tab closed.','タブは閉じられました。','标签已关闭'],
    'tabBusy':['Tab is busy. Try again shortly.','処理中です。しばらくしてから再試行してください。','标签正在切换状态，请稍后再试'],
    'deleteTab':['Delete this tab?','このタブを削除しますか？','删除此标签？'],
    'keepProfile':['By default, your profile is kept. Reuse the same browser, version and group profile to reopen it.','既定ではデータを保持します。同じブラウザー、バージョン、グループ設定で再度開けます。','默认保留浏览器数据。使用相同的浏览器、版本和分组配置可重新打开。'],
    'purgeProfile':['Permanently delete sign-ins, history and site data for this profile too','この設定のログイン情報、履歴、サイトデータも完全に削除する','同时永久删除此配置的登录信息、历史记录和网站数据'],
    'allAsleep':['All tabs are asleep. Click a tab to wake it.','すべてのタブはスリープ中です。クリックして再開します。','所有标签已睡眠，点击标签唤醒'],
    'stopSharingConfirm':['This stops recording and revokes sharing. Continue?','録画と共有を停止します。続行しますか？','此操作将停止录制并撤销分享，继续吗？'],
    'profileHelp':['Reuse this profile with the same browser and version to keep your data.','同じブラウザーとバージョンで同じ名前を使うと、データを引き継げます。','同一浏览器和版本使用相同配置名可保留数据'],
    'addBrowser':['Add browser','ブラウザーを追加','添加浏览器'],
    'switchTab':['Switching tabs…','タブを切り替えています…','正在切换标签…'],
    'restoreTab':['Restoring browser session…','セッションを復元しています…','正在恢复浏览器会话…'],
    'wakeTab':['Waking up browser…','ブラウザーを再開しています…','正在唤醒浏览器…'],
    'restartTab':['Restarting browser…','ブラウザーを再起動しています…','正在重新启动浏览器…'],
    'firstFrame':['Waiting for the first frame…','最初の映像を待っています…','正在等待首帧画面…'],
    'starting':['Starting…','起動中…','启动中'],
    'stream':['Stream','映像方式','视频流'],
    'h264Mode':['H.264 · Less data','H.264 · 省帯域','H.264 · 省带宽'],
    'imageMode':['MJPEG · Muted only','MJPEG · ミュート時のみ','图片流 · 仅静音时'],
    'imageReconnect':['Image stream interrupted. Reconnecting…','画像ストリームが途切れました。再接続中…','图片流中断，正在重新连接…'],
    'quality':['Quality','画質','画质'],
    'dataSaver':['Data saver','データ節約','省流'],
    'balanced':['Balanced','標準','均衡'],
    'high':['High','高画質','高清'],
    'startRecording':['Start recording','録画を開始','开始录制'],
    'stopRecording':['Stop recording','録画を停止','停止录制'],
    'preparing':['Preparing…','準備中…','准备中…'],
    'recordings':['Recordings','録画一覧','我的录像'],
    'unmute':['Unmute','ミュート解除','开启声音'],
    'mute':['Mute','ミュート','静音'],
    'bookmarks':['Bookmarks','ブックマーク','书签'],
    'manageBookmarks':['Add and manage bookmarks','ブックマークの追加と管理','添加和管理书签'],
    'closePopupHelp':['Close pop-up and return','ポップアップを閉じて戻る','关闭弹窗并返回上一页'],
    'closePopup':['Close pop-up','ポップアップを閉じる','关闭弹窗'],
    'back':['Back','戻る','后退'],
    'forward':['Forward','進む','前进'],
    'reload':['Reload','再読み込み','刷新'],
    'addressHint':['Enter a web address and press Enter','URL を入力して Enter キーを押してください','输入网站地址，按 Enter 访问'],
    'url':['URL','URL','网址'],
    'go':['Go','移動','跳转'],
    'welcome':['Where to today?','今日はどこへ行きますか？','今天想去哪里？'],
    'welcomeHelp':['Choose a browser and press +, or open a bookmark.','ブラウザーを選んで「＋」を押すか、ブックマークを開きましょう。','选择浏览器后点击「添加」，也可以直接打开书签。'],
    'remoteScreen':['Remote browser screen','リモートブラウザー画面','远程浏览器画面'],
    'noBrowsers':['No browsers running','起動中のブラウザーはありません','暂无运行中的浏览器'],
    'hide':['Hide','非表示','隐藏'],
    'show':['Show','表示','显示'],
    'notify':['Notify','通知先','通知'],
    'emailAlerts':['Email alerts','メール通知','邮件通知'],
    'close':['Close','閉じる','关闭'],
    'recordingHelp':['Each tab records separately with desktop audio. Recording continues when you switch or hide tabs.','タブごとに音声付きで録画します。タブを切り替えたり非表示にしたりしても録画は続きます。','每个标签独立录制，包含桌面声音。切换和隐藏不会中断录制。'],
    'myBookmarks':['My bookmarks','ブックマークの管理','我的书签'],
    'name':['Name','名前','名称'],
    'bookmarkHint':['Optional, defaults to the domain','省略時はドメイン名を使用','可选，默认使用域名'],
    'addBookmark':['Add bookmark','ブックマークを追加','添加书签'],
    'recipient':['Recipient email','通知先メールアドレス','收件邮箱'],
    'alertHelp':['Get an alert if the connection drops or the browser stops responding. Clear the address and save to turn alerts off.','切断や応答停止が続くと通知します。無効にするにはアドレスを消して保存してください。','连接持续中断或浏览器无响应时通知。清空地址并保存即可关闭。'],
    'cancel':['Cancel','キャンセル','取消'],
    'save':['Save','保存','保存'],
    'pageOptions':['Page options','ページの選択肢','网页下拉选项'],
    'ok':['OK','決定','确定'],
    'audioFailed':['Could not enable audio. Please try again.','音声を有効にできません。もう一度お試しください。','无法开启声音，请再试一次'],
    'temporary':['Temporary session','一時セッション','临时会话'],
    'videoReconnect':['H.264 stream interrupted. Reconnecting…','H.264 映像が途切れました。再接続中…','H.264 视频中断，正在重新连接…'],
    'connecting':['Connecting to desktop…','デスクトップに接続中…','正在连接桌面…'],
    'reconnecting':['Desktop disconnected. Reconnecting…','デスクトップが切断されました。再接続中…','桌面连接断开，正在重连…'],
    'running':['Running','実行中','运行中'],
    'sleeping':['Sleeping','スリープ中','已睡眠'],
    'stalled':['Unresponsive or disconnected','応答なし、または切断済み','无响应或已断开'],
    'hidden':['Hidden','非表示','已隐藏'],
    'hiddenDesktop':['Desktop hidden. Select a tab to show it.','非表示中です。タブを選択すると表示されます。','画面已隐藏，点击标签恢复显示'],
    'closeTab':['Close tab','タブを閉じる','关闭标签页'],
    'startupTimeout':['Startup timed out. Check the server logs.','起動がタイムアウトしました。サーバーログを確認してください。','启动超时，请检查管理服务日志'],
    'chooseDate':['Choose a date','日付を選択','选择日期'],
    'chooseTime':['Choose a time','時刻を選択','选择时间'],
    'chooseDateTime':['Choose a date and time','日時を選択','选择日期和时间'],
    'chooseColor':['Choose a color','色を選択','选择颜色'],
    'chooseMonth':['Choose a month','月を選択','选择月份'],
    'chooseWeek':['Choose a week','週を選択','选择周'],
    'pageAlert':['Page alert','ページからの通知','网页提示'],
    'pagePrompt':['Page prompt','ページからの入力要求','网页请求输入'],
    'pageConfirm':['Page confirmation','ページからの確認','网页请求确认'],
    'leavePage':['Leave this page?','このページを離れますか？','离开此网页？'],
    'typeSuggestion':['Type or choose a suggestion','入力するか候補を選択','输入或选择建议'],
    'currentPage':['Current page','現在のページ','当前页面'],
    'leave':['Leave','離れる','离开'],
    'localChrome':['Local Chrome','ローカル Chrome','本机 Chrome'],
    'firefoxStable':['Firefox Stable','Firefox 正式版','Firefox 正式版'],
    'firefoxPinned':['Firefox (pinned)','Firefox 固定版','Firefox 固定版'],
    'saveChanges':['Save changes','変更を保存','保存修改'],
    'delete':['Delete','削除','删除'],
    'confirmDeleteBookmark':['Delete bookmark “{0}”?','ブックマーク「{0}」を削除しますか？','删除书签「{0}」？'],
    'merging':['Merging video. Please wait…','動画を結合中です。しばらくお待ちください…','视频整合中，请稍候…'],
    'noRecordings':['No recordings yet','録画はまだありません','还没有录像'],
    'interrupted':['Interrupted','録画中断','录制中断'],
    'downloadMp4':['Download MP4','MP4 をダウンロード','下载 MP4'],
    'recordingFailed':['Recording failed. Check disk space and server logs.','録画に失敗しました。空き容量とサーバーログを確認してください。','未能完成录制，请检查磁盘与服务日志'],
    'confirmDeleteRecording':['Permanently delete this recording and its segments?','この録画と分割ファイルを完全に削除しますか？','永久删除这条录像和分段文件？'],
    'clockDrift':['Clock offset {0} s. Check the virtual machine clock.','時刻の差は {0} 秒です。仮想マシンの時計を確認してください。','时钟偏差 {0} 秒，请检查虚拟机时钟'],
    'clockDetail':['Container time {0} · Local offset {1} s (±{2} ms)','コンテナ時刻 {0} · 端末との差 {1} 秒（±{2} ms）','容器时间 {0} · 相对本机 {1} 秒（±{2} ms）'],
    'urlRequired':['Enter a URL.','URL を入力してください。','请输入网址'],
    'urlProtocol':['Only HTTP and HTTPS are supported.','HTTP と HTTPS のみ対応しています。','仅支持 HTTP 和 HTTPS'],
    'bookmarkRemoved':['Bookmark removed. Reload the page.','ブックマークは削除されました。再読み込みしてください。','书签已删除，请刷新'],
    'invalidBookmark':['Check the name and URL.','名前と URL を確認してください。','请检查名称和地址'],
    'urlCredentials':['URLs must not contain credentials.','URL に認証情報を含めることはできません。','网址不能包含账号密码'],
    'localLimit':['You can open up to 8 tabs.','同時に開けるタブは 8 個までです。','最多同时打开 8 个标签页'],
    'invalidProfile':['Use up to 32 letters (A–Z), digits, underscores or hyphens.','プロファイル名は半角英数字、_、- のみで 32 文字以内です。','配置名仅允许英文、数字、下划线和短横线，最多 32 位'],
    'profileInUse':['This profile is in use.','このプロファイルは使用中です。','此配置正在使用'],
    'mailUnavailable':['Email is unavailable or the session has ended.','メールが利用できないか、セッションが終了しました。','邮件服务不可用或会话已结束'],
    'invalidRecipient':['Enter a valid recipient email.','有効なメールアドレスを入力してください。','请填写有效的收件邮箱'],
    'sessionEnded':['Session ended.','セッションが終了しました。','会话已结束'],
    'reopenTab':['Session ended. Open a new tab.','セッションが終了しました。新しいタブを開いてください。','会话已结束，请重新添加标签页'],
    'recordingConflict':['Tab closed or already recording.','タブは閉じられたか、すでに録画中です。','标签已关闭或正在录制'],
    'recordingBusy':['Wait for processing to finish before deleting.','処理が終わってから削除してください。','无法删除正在处理的录制'],
    'unsupportedVersion':['Unsupported browser version.','未対応のブラウザーバージョンです。','不支持的浏览器版本'],
    'streamUnavailable':['Video stream unavailable.','映像を取得できません。','视频流不可用'],
    'streamTimeout':['Video stream timed out.','映像の取得がタイムアウトしました。','视频流超时'],
    'createContainer':['Create container','コンテナの作成','创建容器'],
    'startContainer':['Start container','コンテナの起動','启动容器'],
    'containerAddress':['Get container address','コンテナのアドレス取得','获取容器地址'],
    'connectBrowser':['Connect to browser','ブラウザーへの接続','连接浏览器容器'],
    'startDesktop':['Start desktop','デスクトップの起動','启动桌面'],
    'stageFailed':['{0} failed: {1}','{0}に失敗しました：{1}','{0}失败：{1}'],
    'dockerTimeout':["Docker Engine request timed out.","Docker Engine への接続がタイムアウトしました。","Docker Engine 请求超时"],
    'browserUnavailable':["Browser service unavailable.","ブラウザーサービスを利用できません。","浏览器服务不可用"],
    'missingConfig':["Browser image or network configuration is missing.","ブラウザーイメージまたはネットワークの設定がありません。","缺少浏览器镜像或网络配置"],
    'dockerVersion':["Invalid Docker Engine version.","Docker Engine のバージョンが無効です。","Docker Engine 版本无效"],
    'managerNotReady':["Manager is not ready.","管理サービスの準備ができていません。","管理服务未就绪"],
    'startupCancelled':["Startup canceled.","起動をキャンセルしました。","启动已取消"],
    'unknownAction':["Unknown management action.","不明な管理操作です。","未知管理操作"],
    'unknownDesktop':["Unknown desktop action.","不明なデスクトップ操作です。","未知桌面操作"],
    'unknownOperation':["Unknown action.","不明な操作です。","未知操作"],
    'dialogClosed':["The dialog has closed.","ダイアログは閉じられました。","对话框已关闭"],
    'reopenPicker':["Open the dropdown again.","プルダウンを開き直してください。","请重新打开下拉框"],
    'invalidControl':["Invalid input or changed control. Please try again.","入力が無効か、項目が変更されました。もう一度選択してください。","输入无效或控件已变化，请重新选择"],
    'optionsChanged':["The options changed. Please select again.","選択肢が変わりました。もう一度選択してください。","选项已变化，请重新选择"],
    'installBrowser':["Run npm run browsers -- {0} to install the browser.","npm run browsers -- {0} でブラウザーをインストールしてください。","请先运行 npm run browsers -- {0} 安装浏览器"],
    'installDependencies':["Run npm install to install dependencies.","npm install で依存関係をインストールしてください。","请先运行 npm install 安装依赖"],
    'loginRequired':["Please sign in first.","ログインしてください。","请先登录"],
    'inputTooLong':["Input is too long.","入力が長すぎます。","输入过长"],
    'invalidFragment':["Invalid MP4 fragment.","MP4 の断片が無効です。","无效的 MP4 分片"],
    'ffmpegFailed':["FFmpeg failed. Check free space and logs.","FFmpeg の処理に失敗しました。空き容量とログを確認してください。","FFmpeg 处理失败，请检查磁盘空间和日志"],
    'noSegments':["No video segments available.","動画セグメントがありません。","没有可用的视频分段"],
    'recordingCanceled':["Recording canceled.","録画をキャンセルしました。","录制已取消"],
    'handshakeTimeout':["Handshake timed out.","ハンドシェイクがタイムアウトしました。","握手超时"],
    'desktopStarted':["Desktop already started.","デスクトップは起動済みです。","桌面已启动"],
    'desktopNotReady':["Desktop is not ready yet.","デスクトップの準備ができていません。","桌面尚未就绪"],
    'videoConnectFailed':["Could not connect to the video stream.","映像に接続できません。","无法连接视频流"],
    'invalidVideo':["Invalid video format.","動画形式が無効です。","视频格式错误"],
    'windowLabel':["{0} window","{0} ウィンドウ","{0} 窗口"],
    'notReady':["{0} is not ready","{0} の準備ができていません","{0}未就绪"],
    'vncClosed':['VNC closed the connection before sending its greeting.','VNC の初期応答前に接続が切れました。','VNC 在发送握手信息前关闭了连接。'],
    'vncInvalid':['Invalid VNC greeting.','VNC の初期応答が不正です。','VNC 握手信息格式无效。'],
    'vncHandshake':["VNC handshake","VNC ハンドシェイク","VNC 握手"],
    'exited':["{0} exited ({1})","{0} が終了しました（{1}）","{0} 已退出 {1}"],
    'required':["Please fill out this field.","この項目を入力してください。","请填写此字段"],
    'invalidValue':["Enter a valid value.","有効な値を入力してください。","请输入有效的值"],
    'networkError':["Connection failed. Please try again.","接続できません。もう一度お試しください。","网络连接失败，请重试"],
    'requestFailed':["Request failed. Check the server logs.","リクエストに失敗しました。サーバーログを確認してください。","请求失败，请检查服务日志"]
  }
  const languages=['en','ja','zh-CN']
  const selector=document.querySelector('#language')
  let lang='en'
  const key='station.language'
  try{const saved=localStorage.getItem(key);if(languages.includes(saved))lang=saved}catch{}
  // Older workers and saved browser labels may still send Chinese source strings.
  const messageIds=new Map(Object.entries(messages).flatMap(([id,[en,,zh]])=>[[en,id],[zh,id]]))
  function t(source,...args){
    source=messageIds.get(source)??source
    const text=Object.hasOwn(messages,source)?messages[source][languages.indexOf(lang)]??source:source
    return text.replace(/\{(\d+)\}/g,(token,index)=>args[index]??token)
  }
  function browserName(name){
    return name.replace(/^Firefox (Stable|\(pinned\)|正式版|固定版)/,label=>t(label))
  }
  function errorText(message){
    if(!message)return ''
    if(message==='Invalid URL')return t('invalidValue')
    if(Object.hasOwn(messages,message)||messageIds.has(message))return t(message)
    if(/^(Failed to fetch|Load failed|NetworkError|Network request failed)/i.test(message))return t('networkError')
    const stage=message.match(/^(.+?)(?: failed: |失败：)([\s\S]*)$/)
    if(stage)return t('stageFailed',t(stage[1]),errorText(stage[2]))
    const install=message.match(/^(?:Run|请先运行) npm run browsers -- (\S+) (?:to install the browser\.|安装浏览器)$/)
    if(install)return t('installBrowser',install[1])
    const waiting=message.match(/^(.+?)(?: is not ready(?: · |$)|未就绪\s*)([\s\S]*)$/)
    if(waiting){
      const windowName=waiting[1].match(/^(.+) (?:window|窗口)$/)
      const name=windowName?t('windowLabel',browserName(windowName[1])):t(waiting[1])
      return [t('notReady',name),errorText(waiting[2])].filter(Boolean).join(' · ')
    }
    const exit=message.match(/^(\S+) exited \((\S+?)\)([\s\S]*)$/)||message.match(/^(\S+) 已退出 (\S+)([\s\S]*)$/)
    if(exit)return t('exited',exit[1],exit[2])+exit[3]
    return message
  }
  function validation(input){
    input.setCustomValidity('')
    if(input.validity.valid)return
    const id=input.validity.valueMissing?'required':input.type==='email'?'invalidRecipient':
      input.id==='shareMinutes'?'invalidDuration':'invalidValue'
    input.setCustomValidity(t(id))
  }
  document.addEventListener?.('invalid',event=>{
    if(event.target.tagName==='INPUT')validation(event.target)
  },true)
  document.addEventListener?.('input',event=>event.target.setCustomValidity?.(''))
  document.addEventListener?.('close',event=>{
    for(const input of event.target.querySelectorAll?.('input:invalid')||[])input.setCustomValidity('')
  },true)
  function apply(){
    for(const input of document.querySelectorAll('input:invalid'))if(input.validity.customError)validation(input)
    for(const el of document.querySelectorAll('[data-error]'))el.textContent=errorText(el.dataset.error)
    selector.value=lang
    document.documentElement.lang=lang
    for(const el of document.querySelectorAll('[data-i18n]'))el.textContent=t(el.dataset.i18n)
    for(const attr of ['title','placeholder','aria-label','alt']){
      for(const el of document.querySelectorAll('[data-i18n-'+attr+']'))
        el.setAttribute(attr,t(el.getAttribute('data-i18n-'+attr)))
    }
  }
  selector.onchange=()=>{
    if(!languages.includes(selector.value))return
    lang=selector.value
    try{localStorage.setItem(key,lang)}catch{}
    apply()
    document.dispatchEvent(new Event('languagechange'))
  }
  apply()
  return {t,errorText,browserName,get lang(){return lang}}
})()
