# 0018 - Local Pinterest Pins

The owner accepted Threads locally and selected Pinterest next. Paid validation is pending. The simulator runs behind DEMO_ENABLED without Pinterest OAuth, provider requests or fees.

Pinterest is a planner channel. A missing count on an older brief means zero. The owner picks one of two fictional boards before submission. The board, title, description, image and tracked link are part of the approved snapshot, so another board needs a new approval.

A Pin has its own title and link fields. The link stays out of the description and is not counted. The receipt fingerprint covers the title and the link.

Every Pin needs an image. Studio gained a tall layout of 1000 by 1500 pixels, the shape Pinterest recommends in its ad specifications. The simulator accepts only this layout. That is our rule: Pinterest does not state one for ordinary Pins. The tall layout can be used on other channels that accept a Studio image, except Instagram, which still needs a square one.

Three Pins per board per day is a simulator rule.

Pinterest requires a person to choose each Pin that is published. The simulator sends one approved Pin at a time. Automation can draft Pins but cannot send them.

A live adapter can send the private Studio image directly, because the API accepts image data as well as a public address. With Trial access only the creator can see a Pin, so a public Pin needs Standard access. Pinterest also forbids storing data read from its API, so the design of live receipts must be checked against that rule first.
