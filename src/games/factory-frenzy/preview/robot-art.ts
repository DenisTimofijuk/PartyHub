import { facing, type Robot } from './fixture.js';

// Original overhead robot illustration. Front rotates; the identifying number does not.
export function robotGraphic(robot: Robot) {
  return `<g transform="rotate(${facing[robot.front].angle} 50 50)">
    <path d="M27 29h46l5 8v44l-7 7H29l-7-7V37z" fill="#121422"/>
    <rect x="17" y="38" width="13" height="43" rx="4" fill="#151826" stroke="#71819b" stroke-width="2"/>
    <rect x="70" y="38" width="13" height="43" rx="4" fill="#151826" stroke="#71819b" stroke-width="2"/>
    <path d="M20 49h7m-7 10h7m-7 10h7m46-20h7m-7 10h7m-7 10h7" stroke="#9cabc0" stroke-width="2" opacity=".65"/>
    <rect x="26" y="28" width="48" height="55" rx="12" fill="${robot.color}" stroke="#101323" stroke-width="3"/>
    <path d="M32 63v7q0 7 8 7h20q8 0 8-7v-7" fill="#171526" opacity=".28"/>
    <path d="M30 35q2-9 12-9h16q10 0 12 9" fill="none" stroke="#fff9ee" stroke-opacity=".8" stroke-width="2"/>
    <path d="M50 7 64 24H36z" fill="#fffdf3" stroke="#171324" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="34" cy="41" r="3" fill="#23213a"/><circle cx="66" cy="41" r="3" fill="#23213a"/>
  </g>
  <circle cx="50" cy="50" r="16.5" fill="#14192a" stroke="${robot.color}" stroke-width="2"/>
  <text class="robot-number" x="50" y="50" dominant-baseline="central" text-anchor="middle" fill="#fffaf0" font-size="21" font-weight="950">${robot.id}</text>`;
}

export const robotIcon = (robot: Robot) =>
  `<svg class="robot-icon" viewBox="0 0 100 100" aria-hidden="true">${robotGraphic(robot)}</svg>`;
