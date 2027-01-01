// Starting points for people who show finished jobs. Every text is general
// advice and passes the claim check of the studio. {service} is the confirmed offer.
type Caption = { title: string; text: string };
type Trade = {
  name: string;
  match: RegExp;
  captions: Caption[];
  // Winter, spring, summer and autumn.
  seasons: [Caption, Caption, Caption, Caption];
};
const shared: Caption[] = [
  {
    title: "Before and after: {service}",
    text: "Before and after: {service}.\n\nThinking about the same job? Take a photo from a few steps back and send it with your request. It makes the first answer much more useful.",
  },
  {
    title: "A finished job: {service}",
    text: "Another finished job: {service}.\n\nIf something at your place looks like the first picture, tell us about it. Mention the size, the access and when you would like it done.",
  },
];
export const trades = {
  exterior: {
    name: "Pressure washing and windows",
    match: /wash|driveway|window|patio|deck|siding|exterior/i,
    captions: [
      ...shared,
      {
        title: "What a good wash changes",
        text: "The same surface, before and after {service}.\n\nShade and damp bring the green layer back first. Look at the side of the house that gets the least sun.",
      },
    ],
    seasons: [
      {
        title: "Check shaded steps for ice and algae",
        text: "Damp steps in the shade get slippery in winter. Walk the path to your door and note where you slide.",
      },
      {
        title: "Pollen, salt and the first warm weekend",
        text: "Winter leaves salt and grit behind, then pollen settles on top. Look at the driveway and the window frames before the season starts.",
      },
      {
        title: "Get the patio ready for guests",
        text: "Planning a summer evening outside? Move the furniture once and look at what it was hiding.",
      },
      {
        title: "Leaves leave stains",
        text: "Wet leaves leave brown marks on concrete and wood. Sweep first, then look at what stays.",
      },
    ],
  },
  cleaning: {
    name: "House and office cleaning",
    match: /clean|maid|janitor|housekeep|carpet/i,
    captions: [
      ...shared,
      {
        title: "One room at a time",
        text: "The same room, before and after {service}.\n\nA short list helps: which rooms, which surfaces, and what matters most to you.",
      },
    ],
    seasons: [
      {
        title: "After the holidays",
        text: "Guests are gone and the crumbs are still there. Start with the kitchen and the entrance, where most of it lands.",
      },
      {
        title: "Spring cleaning without losing a weekend",
        text: "Write down the three spots that bother you most. Begin there and leave the rest for another day.",
      },
      {
        title: "Dust, open windows and pets",
        text: "Open windows bring in dust. Wipe the sills and the fan blades first, or it all comes back down.",
      },
      {
        title: "Before the family arrives",
        text: "Guest room, bathroom, oven. Those are the places people notice when they stay for a few days.",
      },
    ],
  },
  hvac: {
    name: "Heating and cooling",
    match: /hvac|heat|cool|air.?con|furnace|boiler|\bac\b/i,
    captions: [
      ...shared,
      {
        title: "What the old filter looked like",
        text: "Old and new, side by side: {service}.\n\nA clogged filter makes the system work harder. Hold yours against the light. If no light comes through, it is time.",
      },
    ],
    seasons: [
      {
        title: "Rooms that stay cold",
        text: "One room never gets warm? Check that the vent is open and nothing stands in front of it. Write down which rooms are affected.",
      },
      {
        title: "Test the cooling before you need it",
        text: "Run the cooling for a few minutes on a mild day. Strange noises are easier to deal with now than in the first hot week.",
      },
      {
        title: "Keep the outdoor unit clear",
        text: "The outdoor unit needs air on every side. Cut back plants and remove grass clippings around it.",
      },
      {
        title: "First cold night",
        text: "Switch the heating on for an hour before the first cold night. A dusty smell at the start is common. A burning smell that stays is a reason to switch it off and call.",
      },
    ],
  },
  roofing: {
    name: "Roofing and gutters",
    match: /roof|gutter|shingle|skylight|chimney/i,
    captions: [
      ...shared,
      {
        title: "Seen from the ground",
        text: "Before and after {service}.\n\nYou can spot a lot from the ground: missing pieces, dark patches and bent edges. Take a photo and stay off the roof.",
      },
    ],
    seasons: [
      {
        title: "Icicles tell a story",
        text: "Long icicles along one edge can mean that warm air is escaping there. Take a photo of where they hang.",
      },
      {
        title: "After the winter storms",
        text: "Walk around the house after a storm. Look for pieces on the lawn, bent gutters and water marks under the ceiling.",
      },
      {
        title: "Sun and heat",
        text: "Curled edges are easiest to see in bright sunlight. Compare the sunny side with the shaded one.",
      },
      {
        title: "Gutters before the heavy rain",
        text: "Full gutters send water down the wall. Look for overflow marks under the edge after the next rain.",
      },
    ],
  },
  landscaping: {
    name: "Lawn and landscaping",
    match: /lawn|landscap|garden|tree|mow|yard|irrigation/i,
    captions: [
      ...shared,
      {
        title: "The same corner of the yard",
        text: "The same corner, before and after {service}.\n\nTell us how you want to use the space: children, dogs, shade or less mowing. That decides the plan.",
      },
    ],
    seasons: [
      {
        title: "Plan while nothing grows",
        text: "Winter is a quiet time for planning. Photograph the yard from an upstairs window and mark what you want to change.",
      },
      {
        title: "First cut of the year",
        text: "Keep the first cut high. Short grass after winter dries out quickly.",
      },
      {
        title: "Water early in the day",
        text: "Water early in the morning, when less of it evaporates. Deep and seldom is better than a little every day.",
      },
      {
        title: "What to do with the leaves",
        text: "A thick layer of leaves keeps light from the grass. A thin one can be mulched into the lawn.",
      },
    ],
  },
  plumbing: {
    name: "Plumbing",
    match: /plumb|drain|pipe|water heater|sewer|faucet/i,
    captions: [
      ...shared,
      {
        title: "Behind the wall",
        text: "Before and after {service}.\n\nKnow where your main water valve is before you need it. Try once whether it turns.",
      },
    ],
    seasons: [
      {
        title: "Keep pipes from freezing",
        text: "Pipes on outside walls freeze first. Open the cabinet doors under the sink on very cold nights, so warm air gets in.",
      },
      {
        title: "Turn the outdoor tap on slowly",
        text: "Open the outdoor tap slowly after winter and check inside for drips at the same time.",
      },
      {
        title: "Before you leave on holiday",
        text: "Going away? Close the main valve and look under each sink once.",
      },
      {
        title: "Disconnect the garden hose",
        text: "Take the hose off before the first frost. Water that stays inside can split the tap.",
      },
    ],
  },
  painting: {
    name: "Painting and repairs",
    match: /paint|drywall|handyman|remodel|renovat|floor|tile|carpent|fence/i,
    captions: [
      ...shared,
      {
        title: "Preparation is most of the work",
        text: "Before and after {service}.\n\nMost of the result comes from the preparation. Look at corners and edges first when you compare.",
      },
    ],
    seasons: [
      {
        title: "Indoor jobs for short days",
        text: "Short days are a good time for indoor walls. Look at them with a lamp held sideways, and every dent shows.",
      },
      {
        title: "What winter did to the outside",
        text: "Press a fingertip on old exterior paint. If it feels chalky or flakes, put it on the list.",
      },
      {
        title: "Dry days matter",
        text: "Exterior work needs a few dry days in a row. Plan some slack around the date you have in mind.",
      },
      {
        title: "Before the heating season",
        text: "Gaps around window frames let warm air out. Hold your hand there on a windy day.",
      },
    ],
  },
  general: {
    name: "Another trade",
    match: /(?!)/,
    captions: shared,
    seasons: [
      {
        title: "Plan the year ahead",
        text: "Write down the jobs you put off last year. Sort them by what gets worse when you wait.",
      },
      {
        title: "A walk around the property",
        text: "Take ten minutes and your phone. Photograph everything that needs attention, then decide what comes first.",
      },
      {
        title: "Jobs to do before the holidays",
        text: "Think about access and noise when you plan work for the summer. Morning or afternoon, who is at home, where can a van park?",
      },
      {
        title: "Ready for the cold season",
        text: "Look at doors, outdoor taps and paths before the weather turns. Small gaps are easier to close now.",
      },
    ],
  },
} satisfies Record<string, Trade>;
export type TradeId = keyof typeof trades;
export const tradeOf = (service: string): TradeId =>
  (Object.keys(trades) as TradeId[]).find((id) =>
    trades[id].match.test(service),
  ) ?? "general";
// December to February is winter on the northern half of the earth.
export const seasonOf = (month: number) => Math.floor((month % 12) / 3);
export const seasonNames = ["winter", "spring", "summer", "autumn"];
export const withService = (text: string, service: string) =>
  text.replaceAll("{service}", () => service);
