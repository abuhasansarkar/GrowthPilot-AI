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

# Email. SendPulse shows these under SMTP > Dashboard > Connection using server
# settings. Any other SMTP provider works too. Keep the quotes around the password.
SMTP_HOST=smtp-pulse.com
SMTP_PORT=465
SMTP_USER=
SMTP_PASS=''
SMTP_FROM="GrowthPilot <accounts@$domain>"
# Emails of the accounts that may send through /api/send-email, separated by commas.
# Not the API key of SendPulse. Empty means nobody.
EMAIL_API_USERS=

# Uploaded pictures in Cloudflare R2: a private bucket and an API token with "Object
# Read & Write" for this bucket only. The endpoint looks like
# https://ACCOUNT_ID.r2.cloudflarestorage.com, or for a bucket with the EU jurisdiction
# https://ACCOUNT_ID.eu.r2.cloudflarestorage.com. Then set MEDIA_STORE to r2.
MEDIA_STORE=database
S3_ENDPOINT=
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=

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

# A copy of each backup outside this server. These two lines suit Cloudflare R2 with
# a second bucket and its own token. Another S3 storage needs Other and its region.
OFFSITE_PROVIDER=Cloudflare
OFFSITE_REGION=auto
OFFSITE_BUCKET=
OFFSITE_ENDPOINT=
OFFSITE_ACCESS_KEY=
OFFSITE_SECRET_KEY=

# Nothing is published until this is true.
LIVE_PUBLISH_ENABLED=false
# For the first tests: only this workspace ID may publish. Empty means all of them.
OUTBOUND_CANARY=

# Emails to past customers, and how many may leave in one hour. Ask your mail
# provider first. Sign-in emails use the same account and the same limits.
CUSTOMER_MAIL_LIVE=false
CUSTOMER_MAIL_HOURLY=40
# Follow-up emails to people who agreed on a website form.
FOLLOWUP_LIVE=false
# Updates to the CRM of a customer. Needs FOLLOWUP_LIVE=true as well.
CRM_LIVE=false

# Google sign-in and Search Console. GSC_LIVE needs Google's verification first.
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GSC_LIVE=false

# Facebook Pages and Instagram use one Meta app. Each switch needs Meta's app review first.
META_APP_ID=
META_APP_SECRET=
META_LIVE=false
INSTAGRAM_LIVE=false

# LinkedIn Pages. The switch needs LinkedIn's approval of the Community Management API.
LINKEDIN_CLIENT_ID=
LINKEDIN_CLIENT_SECRET=
LINKEDIN_LIVE=false

# Google Business Profile uses the Google client above. The switch needs Google's approval.
GOOGLE_BUSINESS_LIVE=false

# Threads has its own app ID and secret in the Meta dashboard.
THREADS_APP_ID=
THREADS_APP_SECRET=
THREADS_LIVE=false

# Pinterest. The switch needs Standard access.
PINTEREST_APP_ID=
PINTEREST_APP_SECRET=
PINTEREST_LIVE=false

# Before an approval, this one workspace may connect those channels, for example
# to record the video that a network asks for. Use your own workspace ID.
CHANNEL_TEST_WORKSPACE=

# Monthly plans by card. While this is false, plans are billed by invoice.
# Production needs a live key of Stripe. Webhook address: https://DOMAIN/v1/billing/stripe
BILLING_LIVE=false
# stripe or polar
BILLING_PROVIDER=stripe
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
# pnpm ops stripe-setup makes both prices and the customer page and prints their IDs.
STRIPE_PRICE_SOLO=
STRIPE_PRICE_AGENCY=
STRIPE_PORTAL=
# The other payment service. Only used with BILLING_PROVIDER=polar.
POLAR_ACCESS_TOKEN=
POLAR_WEBHOOK_SECRET=
POLAR_PRODUCT_SOLO=
POLAR_PRODUCT_AGENCY=
# true uses the test system of Polar with test cards.
POLAR_SANDBOX=false

# Phone app. Notifications need the access token of your Expo account.
PUSH_LIVE=false
EXPO_ACCESS_TOKEN=
APP_SCHEME=growthpilot
# Ask for an update below these versions. Empty accepts every version.
APP_MIN_IOS=
APP_MIN_ANDROID=
APP_STORE_URL=
PLAY_STORE_URL=
# Lets phones open links of this site in the app: TEAMID.bundle.id, then the
# Android package and the SHA-256 prints of its signing keys.
IOS_APP_ID=
ANDROID_PACKAGE=
ANDROID_CERT_SHA256=

# Optional paid AI: reading campaign commands, and writing strategy and posts.
# Both need the key and a daily limit in US cents above 0.
PLANNER_LIVE=false
MARKETING_AI_LIVE=false
AI_DAILY_CENTS=0
OPENAI_API_KEY=
EOF
mkdir -p control
echo "Created .env.production. Fill in the empty lines, then run: sh infra/production/deploy.sh"
