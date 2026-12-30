# Accessibility

Chrome-এ axe-core assertions ও keyboard journey চালানো হয়েছে। Test source-এ যে state-এ violations array খালি থাকার assertion আছে, সেই scope-এই PASS। [Browser results](test-results/final-chrome.json) এবং [control list](evidence/controls.csv) দেখুন।

| Flow                             | যাচাই                                                                                              | সীমা                                                                  |
| -------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Overview                         | preview.spec.ts-এ 360, 768, 1440 ও keyboard business selection                                     | Native assistive technology বাকি                                      |
| Identity                         | identity.spec.ts-এ sign-in axe, narrow layout ও QR enrollment                                      | Real mobile camera ও screen reader বাকি                               |
| Brand, SEO, planning ও workspace | identity.spec.ts, access.spec.ts ও helpers.ts-এ rendered state-এর accessible controls ও axe checks | প্রতিটি dialog, validation state ও contrast mode আলাদা করে চালানো হয়নি |
| Calendar ও Planner               | তিন engine-এ label দিয়ে date, command, count, time                                                 | Keyboard-only drag alternative যাচাই হয়নি                             |

Keyboard দিয়ে Tab/Shift+Tab, Enter, Escape ব্যবহার করে sign-in থেকে workspace ও review পর্যন্ত যান। 200% zoom, Windows high contrast, NVDA ও VoiceOver-এ heading order, focus ফেরত আসা, label, status ও error announcement পরীক্ষা বাকি। WCAG conformance সিদ্ধান্ত স্থগিত।
