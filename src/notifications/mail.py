import json
import os
import smtplib
import ssl
import sys
from email.message import EmailMessage

def deliver(data):
    user = os.getenv("SMTP_USER")
    sender = os.getenv("SMTP_FROM") or user
    host = os.environ["SMTP_HOST"]
    secure = os.getenv("SMTP_SECURE", "false").lower() == "true"
    port = int(os.getenv("SMTP_PORT") or (465 if secure else 587))
    message = EmailMessage()
    message["From"] = sender
    message["To"] = data["email"]
    lang = data.get("lang", "en")
    reasons = {
        "浏览器服务无响应": ("Browser not responding", "ブラウザーが応答していません"),
        "桌面连接中断": ("Desktop disconnected", "デスクトップの接続が切れました"),
        "工作台连接中断": ("Station disconnected", "ワークスペースの接続が切れました"),
    }
    label, reason = data["label"], data["reason"]
    if lang == "zh-CN":
        body = f"{label} 持续出现异常（{reason}）。请打开 Browser Station 检查。"
    elif lang == "ja":
        reason = reasons[reason][1]
        body = f"{label} で問題が続いています。{reason}。Browser Station で確認してください。"
    else:
        label = label.replace("Firefox 正式版", "Firefox Stable").replace("Firefox 固定版", "Firefox (pinned)")
        reason = reasons[reason][0]
        body = f"{label} — {reason}. Open Browser Station to check the session."
    message["Subject"] = "Browser Station · " + reason
    message.set_content(body)
    context = ssl.create_default_context()
    connection = (smtplib.SMTP_SSL(host, port, timeout=12, context=context)
                  if secure else smtplib.SMTP(host, port, timeout=12))
    with connection as smtp:
        if not secure:
            smtp.starttls(context=context)
        if user:
            smtp.login(user, os.environ["SMTP_PASSWORD"])
        smtp.send_message(message)

if __name__ == "__main__":
    try:
        deliver(json.load(sys.stdin))
    except Exception as error:
        print("SMTP:", type(error).__name__, file=sys.stderr)
        sys.exit(1)
