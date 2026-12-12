// The pages that share one layout: a use case, or a way in such as "for Mac". Every size and part named
// here is read from the template it describes, in packages/server/templates.
import bhk3d from '../assets/app/2bhk-3d.png'
import bhk3dCrop from '../assets/app/2bhk-3d-crop.png'
import bhkPlan from '../assets/app/2bhk-plan.png'
import bhkPlanCrop from '../assets/app/2bhk-plan-crop.png'
import bhkWalk from '../assets/app/2bhk-walk-canvas.png'
import bathroom3d from '../assets/app/bathroom-3d.png'
import bathroom3dCrop from '../assets/app/bathroom-3d-crop.png'
import bathroomPlan from '../assets/app/bathroom-plan-crop.png'
import cafe3d from '../assets/app/cafe-3d.png'
import cafePlan from '../assets/app/cafe-plan-crop.png'
import cafeWalk from '../assets/app/cafe-walk-crop.png'
import deck3d from '../assets/app/deck-3d.png'
import deckPlan from '../assets/app/deck-plan-crop.png'
import deckWalk from '../assets/app/deck-walk-crop.png'
import kitchen3d from '../assets/app/kitchen-3d.png'
import kitchenPlan from '../assets/app/kitchen-plan-crop.png'
import kitchenWalk from '../assets/app/kitchen-walk-crop.png'
import office3d from '../assets/app/office-3d.png'
import officePlan from '../assets/app/office-plan-crop.png'
import officeWalk from '../assets/app/office-walk-crop.png'
import studioWalk from '../assets/app/studio-walk-canvas.png'
import wardrobe3d from '../assets/app/wardrobe-3d.png'
import wardrobe3dCrop from '../assets/app/wardrobe-3d-crop.png'
import wardrobePlan from '../assets/app/wardrobe-plan-crop.png'
import type { QA } from '../lib/schema'

interface View {
  image: ImageMetadata
  /** Which view of the app it is: Plan, Walk or 3D. */
  name: string
  caption: string
  alt: string
}

export interface PageData {
  slug: string
  /** The phrase people search for. It is the small label over the headline. */
  label: string
  title: string
  description: string
  /** The headline in two lines. */
  h1: [string, string]
  lede: string
  /** The capture in the app window, and what it shows. */
  window: ImageMetadata
  windowAlt: string
  /** The opening line of "How it works": a dark part, then a grey part. */
  statement: [string, string]
  views: [View, View]
  points: { title: string; text: string }[]
  faq: QA[]
}

const AGENTS = 'Claude Code, Cursor, Codex or another AI agent'
const MAC = 'It is free and open source, and runs on your own computer: Apple silicon, macOS 13 or later.'
const TIGHT = "It tells you what's too tight"
const FITS = "It tells you what doesn't fit"
const ASK = 'Or just ask'
const WATCH = 'Your agent redraws it while you watch.'

export const PAGES: PageData[] = [
  {
    slug: 'kitchen-planner',
    label: 'Kitchen planner',
    title: 'Kitchen planner for Mac: plan a kitchen in 3D | Make Room',
    description:
      'Plan a kitchen in 3D on your Mac. Lay out counters, an island and appliances at real sizes, by hand or with your AI agent, then walk through it.',
    h1: ['Plan a kitchen', 'you can walk through.'],
    lede: 'Make Room is a 3D kitchen planner for Mac. Lay out counters, an island and appliances at real sizes, by hand or with your AI agent.',
    window: kitchen3d,
    windowAlt: 'Make Room showing a 14 by 12 ft kitchen with an island in 3D',
    statement: [
      'Start from a 12 × 14 ft kitchen with an island.',
      'Move the walls to your sizes, swap the parts, and see at once whether everything fits.',
    ],
    views: [
      {
        image: kitchenPlan,
        name: 'Plan',
        caption: 'Every counter and appliance at its real size.',
        alt: 'Floor plan of the kitchen with its measurements',
      },
      {
        image: kitchenWalk,
        name: 'Walk',
        caption: 'Stand at the island and look around, at eye height.',
        alt: 'The kitchen seen from inside at eye height',
      },
    ],
    points: [
      {
        title: 'Real sizes, in feet or metric',
        text: "Type a length and the counter is that long. Type your own fridge's width and depth, and it takes exactly that much floor.",
      },
      {
        title: TIGHT,
        text: 'Make Room flags a walkway that is too narrow, parts that overlap, and anything pushed through a wall.',
      },
      { title: ASK, text: `"Make it a galley kitchen and keep the window over the sink." ${WATCH}` },
    ],
    faq: [
      {
        q: 'Is there a kitchen planner for Mac?',
        a: `Yes. Make Room is a Mac app that plans kitchens in 2D and 3D. ${MAC}`,
      },
      {
        q: 'Can AI design my kitchen layout?',
        a: `Yes. Tell ${AGENTS} the room size and what you want in it. It draws the kitchen in Make Room with real sizes, and you can move anything afterwards.`,
      },
      {
        q: "Can I use my own kitchen's measurements?",
        a: 'Yes. Draw each wall to its real length, or trace a picture of your floor plan after setting its scale.',
      },
    ],
  },
  {
    slug: 'closet-design-tool',
    label: 'Closet design tool',
    title: 'Closet design tool for Mac: design a wardrobe in 3D | Make Room',
    description:
      'Design a closet or fitted wardrobe in 3D on your Mac. Set the width, the bays and the drawers, and see it at real size before you build.',
    h1: ['Design a closet', 'that fits the wall.'],
    lede: 'Make Room is a 3D closet and wardrobe design tool for Mac. Set the width, the bays and the drawers, and see it at real size before you build.',
    window: wardrobe3d,
    windowAlt: 'Make Room showing a fitted wardrobe with three bays in 3D',
    statement: [
      'Start from a fitted wardrobe, 9 ft wide with three bays.',
      'Change the width, height, depth, bays and drawers, and the whole wardrobe redraws itself.',
    ],
    views: [
      {
        image: wardrobePlan,
        name: 'Plan',
        caption: 'The footprint from above, at its real size.',
        alt: 'Plan of the wardrobe from above with its measurements',
      },
      {
        image: wardrobe3dCrop,
        name: '3D',
        caption: 'Shelves, rails and drawers as they will stand.',
        alt: 'The wardrobe in 3D with shelves, hanging rails and drawers',
      },
    ],
    points: [
      {
        title: 'Built from a few numbers',
        text: 'Width, height, depth, bays, drawers and material. Change one and the wardrobe rebuilds to match.',
      },
      {
        title: 'See it in the room',
        text: 'Put the wardrobe in your bedroom plan. Make Room flags it if it overlaps the bed or blocks a door.',
      },
      {
        title: ASK,
        text: '"Make it 11 ft wide with four bays and two drawers." Your agent changes it while you watch.',
      },
    ],
    faq: [
      {
        q: 'Is there a closet design tool for Mac?',
        a: `Yes. Make Room is a Mac app that designs closets and fitted wardrobes in 3D. ${MAC}`,
      },
      {
        q: 'Can I design a wardrobe to my own measurements?',
        a: 'Yes. Type the width, height and depth of your wall space. The bays and shelves spread out to fill it.',
      },
      {
        q: 'Does it give me a cut list?',
        a: "No. The parts list has the wardrobe's overall width, height and depth. It does not break it into panels and shelves to cut.",
      },
      {
        q: 'Can I design other built-in furniture?',
        a: 'Yes. Make Room also has a bookshelf you can size, and you or your agent can define new parts from boxes and cylinders.',
      },
    ],
  },
  {
    slug: 'deck-designer',
    label: 'Deck designer',
    title: 'Deck designer for Mac: design a deck in 3D | Make Room',
    description:
      'Design a deck in 3D on your Mac. Set the size, add a pergola and seating, and stand on it before anything is built.',
    h1: ['Design a deck', 'and stand on it first.'],
    lede: 'Make Room is a 3D deck designer for Mac. Set the size, add a pergola and seating, and stand on it before anything is built.',
    window: deck3d,
    windowAlt: 'Make Room showing a deck with a pergola, a table and armchairs in 3D',
    statement: [
      'Start from a 12 × 16 ft deck with a pergola.',
      'Change the width, the depth and the board size, and the deck rebuilds to match.',
    ],
    views: [
      {
        image: deckPlan,
        name: 'Plan',
        caption: 'The deck, the pergola and the furniture from above, measured.',
        alt: 'Plan of the deck from above with its measurements',
      },
      {
        image: deckWalk,
        name: 'Walk',
        caption: 'Stand under the pergola and look out.',
        alt: 'The view from under the pergola at eye height',
      },
    ],
    points: [
      {
        title: 'Sized by typing',
        text: 'Deck width, depth and board width. Pergola width, depth, height and number of slats. Change one and it redraws.',
      },
      {
        title: 'Furnish it',
        text: 'Add a dining table, armchairs and plants at real sizes, and see what fits on the deck.',
      },
      {
        title: ASK,
        text: '"Make the deck 20 ft wide and move the pergola to the left end." Your agent changes it while you watch.',
      },
    ],
    faq: [
      {
        q: 'Is there a deck designer for Mac?',
        a: `Yes. Make Room is a Mac app that designs decks in 3D. ${MAC}`,
      },
      {
        q: 'Can I design a deck with a pergola?',
        a: 'Yes. The deck template comes with a pergola. You set its width, depth, height and slats.',
      },
      {
        q: 'Does it give me a materials list?',
        a: 'It exports a list of the parts in your design. It does not work out boards, joists or fixings for building.',
      },
    ],
  },
  {
    slug: 'restaurant-floor-plan',
    label: 'Restaurant floor plan',
    title: 'Restaurant floor plan maker for Mac, in 3D | Make Room',
    description:
      'Make a restaurant or café floor plan in 3D on your Mac. Place tables, the counter and the kitchen at real sizes, by hand or with your AI agent.',
    h1: ['Lay out a restaurant', 'and count the seats.'],
    lede: 'Make Room is a 3D restaurant and café floor plan maker for Mac. Place tables, the counter and the kitchen at real sizes, by hand or with your AI agent.',
    window: cafe3d,
    windowAlt: 'Make Room showing a 900 sq ft café with tables, a counter and a kitchen in 3D',
    statement: [
      'Start from a 900 sq ft café with 24 seats.',
      'Move the walls to your space, rearrange the tables, and see where the walkways get tight.',
    ],
    views: [
      {
        image: cafePlan,
        name: 'Plan',
        caption: 'Tables, counter and kitchen from above, measured.',
        alt: 'Floor plan of the café with its measurements',
      },
      {
        image: cafeWalk,
        name: 'Walk',
        caption: 'See the room the way a guest will, from the door.',
        alt: 'The café seen from inside at eye height',
      },
    ],
    points: [
      {
        title: 'Front and back of house',
        text: 'The template has a seating area, window seats, a service counter and a 12 × 10 ft kitchen. Resize any of them.',
      },
      {
        title: TIGHT,
        text: 'Make Room flags a walkway that is too narrow and tables that overlap, so you find out before opening day.',
      },
      {
        title: ASK,
        text: `"Swap the round tables for four-seaters and add two more by the window." ${WATCH}`,
      },
    ],
    faq: [
      {
        q: 'How do I make a restaurant floor plan?',
        a: 'Open the café template in Make Room, set the walls to your space, then place tables, the counter and the kitchen. Or describe the restaurant to your agent and let it draw the plan.',
      },
      {
        q: 'Can I see the restaurant in 3D?',
        a: 'Yes. Every plan is also a 3D model. Switch to Walk to stand inside it at eye height.',
      },
      {
        q: 'Can I share the plan with a contractor or landlord?',
        a: 'Yes. Export a one-page plan as a PDF, or a 3D viewer as a single file that opens in any browser.',
      },
      {
        q: 'Does it check fire exits or accessibility rules?',
        a: 'No. It checks sizes only: tables that overlap, a door that cannot open, and walkways under 3 ft between tables and counters.',
      },
    ],
  },
  {
    slug: 'office-layout-planner',
    label: 'Office layout planner',
    title: 'Office layout planner for Mac, in 3D | Make Room',
    description:
      'Plan an office layout in 3D on your Mac. Place desks, a meeting room and a pantry at real sizes, by hand or with your AI agent.',
    h1: ['Plan an office', 'around the people in it.'],
    lede: 'Make Room is a 3D office layout planner for Mac. Place desks, a meeting room and a pantry at real sizes, by hand or with your AI agent.',
    window: office3d,
    windowAlt: 'Make Room showing an 1,800 sq ft office with 12 desks in 3D',
    statement: [
      'Start from an 1,800 sq ft office with 12 desks.',
      'Move the walls to your floor, add or remove desks, and walk the floor before anyone moves furniture.',
    ],
    views: [
      {
        image: officePlan,
        name: 'Plan',
        caption: 'Desks, rooms and walkways from above, measured.',
        alt: 'Floor plan of the office with its measurements',
      },
      {
        image: officeWalk,
        name: 'Walk',
        caption: 'Walk in from reception and see the floor at eye height.',
        alt: 'The office seen from inside at eye height',
      },
    ],
    points: [
      {
        title: 'Rooms that come with it',
        text: 'An open office, a meeting room, reception, a pantry and a restroom. Resize or remove any of them.',
      },
      {
        title: FITS,
        text: 'Make Room flags desks that overlap, a door that cannot open, and anything pushed through a wall.',
      },
      {
        title: ASK,
        text: `"Fit 16 desks in the open office and keep a clear path to the meeting room." ${WATCH}`,
      },
    ],
    faq: [
      {
        q: 'How do I plan an office layout?',
        a: 'Open the small office template in Make Room, set the walls to your floor, then place desks and rooms. Or tell your agent how many people you need to seat and let it draw the layout.',
      },
      {
        q: 'Can I plan a home office too?',
        a: 'Yes. There is a 10 × 12 ft home office template with a desk, shelves and seating.',
      },
      {
        q: "Can I start from my office's floor plan?",
        a: 'Yes. Take a screenshot of the plan, mark one distance you know to set its scale, and trace the walls.',
      },
      {
        q: 'Can I share the layout with my team?',
        a: 'Yes. Export a 3D viewer as a single file that opens in any browser, or a one-page plan as a PDF.',
      },
    ],
  },
  {
    slug: 'bathroom-planner',
    label: 'Bathroom planner',
    title: 'Bathroom planner for Mac: plan a bathroom in 3D | Make Room',
    description:
      'Plan a bathroom in 3D on your Mac. Place the tub, basin and toilet at real sizes, by hand or with your AI agent.',
    h1: ['Plan a bathroom', 'where everything fits.'],
    lede: 'Make Room is a 3D bathroom planner for Mac. Place the tub, basin and toilet at real sizes, by hand or with your AI agent.',
    window: bathroom3d,
    windowAlt: 'Make Room showing a 6 by 9 ft bathroom in 3D',
    statement: [
      'Start from a 6 × 9 ft bathroom.',
      "Move the walls to your sizes, shift the fittings around, and see at once what fits and what doesn't.",
    ],
    views: [
      {
        image: bathroomPlan,
        name: 'Plan',
        caption: 'Every fitting and the space around it, measured.',
        alt: 'Floor plan of the bathroom with its measurements',
      },
      {
        image: bathroom3dCrop,
        name: '3D',
        caption: 'The same room with its walls, tub and basin at true height.',
        alt: 'The bathroom in 3D with a tub, a basin and a toilet',
      },
    ],
    points: [
      {
        title: 'Small rooms, real sizes',
        text: 'The template has a tub, a basin, a toilet and a washer. Each keeps its true footprint, so an inch matters.',
      },
      {
        title: FITS,
        text: 'Make Room flags fittings that overlap, a door that cannot open, and anything pushed through a wall.',
      },
      { title: ASK, text: `"Swap the tub for a shower and move the basin under the window." ${WATCH}` },
    ],
    faq: [
      {
        q: 'Is there a bathroom planner for Mac?',
        a: `Yes. Make Room is a Mac app that plans bathrooms in 2D and 3D. ${MAC}`,
      },
      {
        q: 'Can I plan a small bathroom?',
        a: 'Yes. The template is 6 × 9 ft, and you can draw any room size from a few feet up.',
      },
      {
        q: "Can I use my own bathroom's measurements?",
        a: 'Yes. Draw each wall to its real length, or trace a picture of your floor plan after setting its scale.',
      },
      {
        q: 'Does it know where my pipes are?',
        a: 'No. It shows whether a layout fits the room. Whether a toilet or shower can move depends on your plumbing.',
      },
    ],
  },
  {
    slug: 'floor-plan-software-mac',
    label: 'Floor plan software for Mac',
    title: 'Floor plan software for Mac, in 2D and 3D | Make Room',
    description:
      'Make Room is floor plan and home design software for Mac. Draw in 2D, see it in 3D and walk through it, by hand or with your AI agent.',
    h1: ['Floor plan software', 'made for the Mac.'],
    lede: 'Make Room is a floor plan and home design app for Mac. Draw in 2D, see it in 3D, and walk through it, by hand or with your AI agent.',
    window: bhkPlan,
    windowAlt: 'Make Room showing the floor plan of a two bedroom flat',
    statement: [
      'A real Mac app, not a website in a window.',
      'It opens design files from Finder, keeps them in a folder on your Mac, and works without an internet connection.',
    ],
    views: [
      {
        image: bhk3dCrop,
        name: '3D',
        caption: 'Every plan is also a 3D model, built as you draw.',
        alt: 'A two bedroom flat in 3D',
      },
      {
        image: studioWalk,
        name: 'Walk',
        caption: 'Stand inside any room at eye height, with daylight through the windows.',
        alt: 'A studio flat seen from inside at eye height',
      },
    ],
    points: [
      {
        title: 'Built for Apple silicon',
        text: 'A change shows on screen in about a hundredth of a second, and a whole flat opens in under a second.',
      },
      {
        title: 'Your files, on your Mac',
        text: 'Each design is one file in a folder you choose. Double-click it in Finder to open it. Copy it, back it up or send it.',
      },
      {
        title: 'Works with your agent',
        text: `Connect ${AGENTS} and ask for a plan in plain words. It draws in the same file you do.`,
      },
    ],
    faq: [
      {
        q: 'What is the best floor plan software for Mac?',
        a: 'It depends on the job. Make Room suits people who want to plan a home or a room in 3D quickly, check real sizes, and have an AI agent do the drawing. It is not a drafting tool for construction drawings.',
      },
      {
        q: 'Does it work on Intel Macs or Windows?',
        a: 'No. Make Room runs on Macs with Apple silicon only, on macOS 13 or later.',
      },
      {
        q: 'Can I open a plan from another app?',
        a: 'You can import a picture of a plan and trace it to scale. You can export your design as a 3D model file, a PDF, a picture or a parts list.',
      },
    ],
  },
  {
    slug: 'floor-plan-to-3d',
    label: 'Floor plan to 3D',
    title: 'Floor plan to 3D: turn a plan picture into a 3D room | Make Room',
    description:
      'Turn a picture of a floor plan into a 3D model on your Mac. Set its scale and trace the walls, or hand the picture to your AI agent and check the sizes it used.',
    h1: ['Turn a floor plan', 'into a 3D room.'],
    lede: 'Make Room turns a picture of a floor plan into a 3D model on your Mac. Set its scale and trace the walls, or hand the picture to your AI agent and check the sizes it used.',
    window: bhk3d,
    windowAlt: 'Make Room showing a two bedroom flat in 3D',
    statement: [
      'Start from a screenshot or photo of your floor plan.',
      'Mark one distance you know, like the length of a wall, and every wall you trace comes out at its real length.',
    ],
    views: [
      {
        image: bhkPlanCrop,
        name: 'Plan',
        caption: 'The traced plan, with every room and wall measured.',
        alt: 'Floor plan of a two bedroom flat with room names and sizes',
      },
      {
        image: bhkWalk,
        name: 'Walk',
        caption: 'The same plan from inside, at eye height.',
        alt: 'The living room of the flat seen from inside at eye height',
      },
    ],
    points: [
      {
        title: 'Set the scale once',
        text: 'Click two points on the picture and type the distance between them. From then on the picture is to scale.',
      },
      {
        title: "Trace, and it's 3D",
        text: 'Draw walls over the picture, then add doors and windows. The 3D model builds as you go.',
      },
      {
        title: 'Or give it to your agent',
        text: '"Draw this floor plan in Make Room." Attach the picture. Your agent reads it and draws the rooms. Check the sizes it used.',
      },
    ],
    faq: [
      {
        q: 'How do I convert a floor plan to 3D?',
        a: 'In Make Room, choose From a floor plan, pick the picture, set its scale, and trace the walls. The 3D model is built as you trace.',
      },
      {
        q: 'Can AI convert a floor plan picture to 3D?',
        a: `Yes, with checking. ${AGENTS} can read the picture and draw the plan in Make Room. Sizes read from a picture can be off, so compare them with the ones you know.`,
      },
      {
        q: 'What kind of picture do I need?',
        a: 'Any clear picture of the plan from straight above, such as a photo of a brochure page or a screenshot of a listing. A PDF does not open, so take a screenshot of the page. You need to know one real distance on it.',
      },
    ],
  },
]
