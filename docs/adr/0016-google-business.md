# 0016 - Local Google Business Profile posts

The owner accepted LinkedIn locally and selected Google Business Profile next. Paid validation is pending. The simulator runs behind DEMO_ENABLED without Google OAuth, provider requests or fees.

Google Business is a planner channel. A missing count on an older brief means zero. The owner picks one of two fictional locations before submission. The location, text and tracked link are part of the approved snapshot, so another location needs a new approval.

Only a standard update is simulated. The tracked link is stored as the address of a Learn more button and stays out of the text, because Google has a separate field for it. The receipt fingerprint covers the button and its address. Offers and events are left out: they need dates or terms that Brand Hub does not verify.

The text limit of 1,500 characters, the image checks and three posts per location per day are simulator rules. The official pages that were read do not confirm them.

The three simulators now share one list of channel names, rules and actions in packages/contracts/demo.ts. Each keeps its own tables and row policies. Existing Instagram and LinkedIn receipts keep the same fingerprint.

A live adapter needs more than this one. Google takes post photos only from a public address, while Studio graphics are private. It also reviews posts after sending, so a live receipt must follow the processing, live and rejected states.
