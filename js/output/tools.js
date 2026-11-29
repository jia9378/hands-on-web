// Line drawings of the tools. The working point of each is at 0,0 and the tool extends
// up (negative y), so it can be turned to lie along its tether.
export const TOOL_ART = {
  pliers: '<path d="M0 0 C-5 -6 -8 -14 -5 -22 L-9 -58 M0 0 C5 -6 8 -14 5 -22 L9 -58 M-5 -22 L5 -22"/><circle cx="0" cy="-24" r="3.4"/><path d="M-11 -30 L-13 -62 M11 -30 L13 -62 M-13 -62 Q-11 -66 -9 -58 M13 -62 Q11 -66 9 -58"/>',
  hammer: '<path d="M-9 0 H9 V-6 L7 -9 V-20 L9 -23 V-27 H-9 V-23 L-7 -20 V-9 L-9 -6 Z"/><path d="M7 -17 H62 V-11 H7 M16 -17 V-11"/>',
  file: '<path d="M-34 0 H26 L34 -4 L26 -8 H-34 Z"/><path d="M-30 0 L-24 -8 M-22 0 L-16 -8 M-14 0 L-8 -8 M-6 0 L0 -8 M2 0 L8 -8 M10 0 L16 -8 M18 0 L24 -8"/><path d="M-34 -6 H-42 L-62 -8 V0 L-42 -2 H-34"/>',
  drill: '<path d="M0 0 L-4 -5 V-30 H4 V-5 Z M-4 -10 L4 -14 M-4 -17 L4 -21 M-4 -24 L4 -28"/><path d="M-6 -30 H6 V-38 H-6 Z"/>',
};
export const ICONS = {
  cursor: '<path d="M7 4 L7 19 L11 15.4 L13.6 21 L16 20 L13.4 14.4 L18.6 14 Z"/>',
  pliers: '<path d="M12 10 C9 7 9 4 11 2 M12 10 C15 7 15 4 13 2 M12 10 C9 13 7 17 6.5 22 M12 10 C15 13 17 17 17.5 22"/><circle cx="12" cy="10" r="1.6"/>',
  hammer: '<path d="M5 4 H16 L19 7 V10 H5 Z M10 10 V22 H13 V10"/>',
  file: '<path d="M4 20 L8 16 M8 16 L18 3 L21 5.5 L11 18.5 Z M11 12.5 L14 15 M13.5 9 L16.5 11.5 M16 6 L19 8.5"/>',
  drill: '<path d="M9 2 H15 V8 H9 Z M10.5 8 V18 L12 22 L13.5 18 V8 M10.5 12 L13.5 10 M10.5 16 L13.5 14"/>',
};
