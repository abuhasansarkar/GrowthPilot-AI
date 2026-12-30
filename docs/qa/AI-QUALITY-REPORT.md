# AI quality

Local planner-এর deterministic behavior মাপা হয়েছে। Paid model চালানো হয়নি। [Vitest results](test-results/units.json) এবং [browser tests](test-results/final-cross.json) দেখুন।

- tests/unit.test.ts-এর একটি test-এর মধ্যে ২০টি input আছে। ১০টি আলাদা business type-এ approved service ও draft_only mode এবং weekly goal পরীক্ষা হয়েছে। ৫টি invalid brief-এ CTA, audience, goal, invalid time ও conflicting time পরীক্ষা হয়েছে। আরও ৫টি untrusted source instruction-এর handling পরীক্ষা হয়েছে। এগুলো ২০টি আলাদা Vitest test হিসেবে গোনা হয়নি।
- BUG-005-এর আগে five Facebook-এ ১টি আসত। এখন ৫টি। BUG-006-এর আগে 10 am and 14:00 গৃহীত হতো। এখন একটি সময় চায় এবং আগের valid count থাকে। Equivalent সময়, midnight, noon ও invalid 25:90-এর unit coverage আছে।
- Browser-এ approved facts ও CTA দিয়ে sample compile, ৪ credit-এ rejection, ৫ credit-এ ৫ deliverable, locked date রেখে regeneration ও saved version-এর assertion আছে। কোনো বাহ্যিক publication হয়নি।
- Extract fields সীমিত grammar ব্যবহার করে। Next week-এর মতো relative date নিজে থেকে নির্ভুলভাবে নির্ধারিত ধরে নেবেন না। Start date, local time, timezone ও destination যাচাই করুন। Multi-turn orchestration ও পূর্ণ variant pack আংশিক।

Brand fidelity, hallucination rate, plagiarism, model latency, token cost ও বহুভাষিক quality-এর score দেওয়া হয়নি। অনুমোদিত test budget পেলে একই source set নিয়ে factual accuracy, voice, unsupported claim ও CTA আলাদাভাবে দুই reviewer-এর মাধ্যমে যাচাই বাকি।
