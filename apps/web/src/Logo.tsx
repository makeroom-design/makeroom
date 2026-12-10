/**
 * The Make Room mark, piece by piece: the top, the side, the front with its opening, then the floor and
 * the wall of the room seen through the opening.
 */
export const LOGO_PIECES = {
  top: 'm916.11 74.242c-2.2422-1.2227-4.8125-1.7148-7.4023-1.332l-772.12 108.53 156.9 85.332 776.06-109.05z',
  side: 'm120.76 1031.5c-0.011718 4.4023 2.3984 8.4609 6.2773 10.57l150.93 82.105 1.2461-837.8-156.9-85.332z',
  front:
    'm303.19 289.63-1.2461 837.59 765.42-107.58c5.9023-0.82812 10.309-5.8789 10.32-11.855l1.5352-827.2zm580.92 535.93c0 0.3125-0.14453 0.57422-0.16797 0.88672-0.011718 0.097656-0.035156 0.17969-0.046874 0.26562-0.55078 5.4375-4.6094 9.9375-10.117 10.703l-387.98 54.527c-0.5625 0.085938-1.1289 0.12109-1.6797 0.12109-6.4922 0-12-5.543-12-12.023l0.76953-418.75c0.011719-5.9766 4.4141-11.027 10.32-11.855l387.99-54.539c3.5156-0.49219 6.9492 0.55078 9.5625 2.832 2.6172 2.293 4.1289 5.5938 4.1172 9.0703z',
  floor: 'm496.34 758.83-0.20312 107.44 338.3-47.547-156.9-85.355z',
  wall: 'm703.25 720.02 156.9 85.344 0.70703-384.78-157.09 22.078z',
}

/** The Make Room mark: a block with a square opening. One color, taken from the text around it. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="60 60 1080 1080" fill="currentColor" aria-label="Make Room">
      {Object.values(LOGO_PIECES).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
