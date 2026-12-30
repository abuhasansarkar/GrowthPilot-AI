# 0039 • Live social channels

Instagram, LinkedIn Pages, Google Business Profile, Threads and Pinterest get real adapters next to the existing Facebook one. The local simulators stay for demo servers. A server shows one or the other, never both.

**Switches.** Each network needs its keys and its own flag, for example `LINKEDIN_LIVE`. A flag says that the network has approved the app for customers. Before that, `CHANNEL_TEST_WORKSPACE` opens the networks for one workspace, so that the owner can test and record the video a review asks for. `LIVE_PUBLISH_ENABLED`, `OUTBOUND_CANARY` and the pause marker still apply to every send. A flag without its keys fails the check that runs before every deployment.

**Sign-in.** OAuth with a random state that works once, for ten minutes and only in the same session. One redirect address serves all five networks. The grant is encrypted with `TOKEN_KEY`, bound to network and workspace, and readable by the owner only. The owner chooses one account per network.

**Approval.** A review is bound to the connected account when it is submitted. Changing the account, the text or the image needs a new approval. The worker checks all of it again before it sends.

**Sending.** Only the calendar sends. There is no "send now", so every post passes the same lease, retry and receipt code. Work that is not public yet, such as an upload or a container, can be repeated. After the publish call a lost answer is uncertain and is never repeated.

**Images.** Instagram, Threads, Google and three website platforms load images from an address. `GET /v1/media/<ticket>/image.jpg` serves one approved image. The ticket is sealed with `TOKEN_KEY`, names the review and its hash, and ends after 45 minutes. It needs a public HTTPS server. LinkedIn and Pinterest receive the file itself.

**Renewal.** The worker renews Threads and Pinterest every hour when due. Google renews at each use, and an Instagram Page token has no end date. LinkedIn gives a renewable grant only to approved partners, so the owner signs in again every 60 days. The app warns seven days before.

**Form link.** Website builders cannot sign an event. `POST /v1/forms/<workspace>/<key>` counts a form as a lead. It keeps a keyed digest of the message to recognize a repeat and nothing that the visitor wrote. Such a lead has no consent, so it is never matched to a post.

Migration `0036_live_channels` adds one table and one function. No network was tested with a real account.
