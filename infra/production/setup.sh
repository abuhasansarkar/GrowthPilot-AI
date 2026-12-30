#!/bin/sh
# Creates .env.production with new random keys. Run it once on the server.
set -eu
cd "$(dirname "$0")/../.."
if [ -e .env.production ]; then
  echo ".env.production already exists. Edit it instead of creating new keys."
  exit 1
fi
domain="${1:?Usage: infra/production/setup.sh app.example.com}"
case "$domain" in *[!a-zA-Z0-9.-]* | *..* | .* | *.) echo "Give a domain such as app.example.com."; exit 2 ;; esac
umask 077
hex() { openssl rand -hex 32; }
cat >.env.production <<EOF
# Keep this file private and keep a copy in a password manager.
# Without BACKUP_KEY no backup can be opened. Without TOKEN_KEY customers must reconnect.
DOMAIN=$domain
APP_ENV=production

# Created for this server. Do not change them by hand.
POSTGRES_PASSWORD=$(hex)
APP_PASSWORD=$(hex)
REDIS_PASSWORD=$(hex)
SESSION_SECRET=$(hex)
TOKEN_KEY=$(openssl rand -base64 32)
BACKUP_KEY=$(hex)

# Email. Your mail provider shows these. Use %40 for an @ inside the user name.
# Example: smtps://USER:PASSWORD@smtp.provider.com:465
SMTP_URL=
MAIL_FROM="GrowthPilot <accounts@$domain>"

# Who may sign up: invite or open. With invite, list the first owners here.
SIGNUP_MODE=invite
SIGNUP_EMAILS=

# Shown on the Help, Terms and Privacy pages.
SUPPORT_EMAIL=
LEGAL_NAME=
LEGAL_ADDRESS=
# Set to true after a lawyer has checked Terms and Privacy.
LEGAL_REVIEWED=false

# Where problems are reported. One of them is enough.
ALERT_EMAIL=
ALERT_WEBHOOK_URL=

# A copy of each backup outside this server, in any S3-compatible storage.
OFFSITE_BUCKET=
OFFSITE_ENDPOINT=
OFFSITE_REGION=
OFFSITE_ACCESS_KEY=
OFFSITE_SECRET_KEY=

# Nothing is published until this is true.
LIVE_PUBLISH_ENABLED=false

# Google sign-in and Search Console. GSC_LIVE needs Google's verification first.
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GSC_LIVE=false

# Facebook Pages. META_LIVE needs Meta's app review first.
META_APP_ID=
META_APP_SECRET=
META_LIVE=false

# Optional paid reading of campaign commands.
PLANNER_LIVE=false
AI_DAILY_CENTS=0
OPENAI_API_KEY=
EOF
mkdir -p control
echo "Created .env.production. Fill in the empty lines, then run: sh infra/production/deploy.sh"
