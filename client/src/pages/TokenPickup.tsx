import { CircleAlert } from "lucide-react";
import "./token-pickup.css";

type Props = {
  token: string;
  preview: boolean;
  deviceIssue: string | null;
  t: (label: string) => string;
};

export default function TokenPickup({ token, preview, deviceIssue, t }: Props) {
  // A paid order can appear before the Windows print queue responds.
  // This is a pickup instruction, never a claim that printing succeeded.
  const needsHelp = !preview && Boolean(deviceIssue);
  return (
    <div className="token-pickup" role="status" aria-atomic="true">
      {needsHelp ? (
        <CircleAlert className="pickup-alert" aria-hidden="true" />
      ) : (
        <svg
          className="pickup-printer"
          viewBox="0 0 148 116"
          aria-hidden="true"
        >
          <rect
            x="28"
            y="5"
            width="70"
            height="38"
            rx="7"
            fill="#fff"
            stroke="#14223b"
            strokeWidth="4"
          />
          <path
            d="M39 15h44"
            stroke="#dbd5ca"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <rect x="8" y="22" width="110" height="54" rx="13" fill="#14223b" />
          <path
            d="M22 33h19"
            stroke="#60718c"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="104" cy="34" r="4" fill="#fac31b" />
          <rect x="18" y="45" width="90" height="14" rx="6" fill="#060f20" />
          <svg x="23" y="52" width="80" height="64" overflow="hidden">
            <g className="pickup-slip">
              <path
                d="M3 -14H77V53L71 49 65 53 59 49 53 53 47 49 41 53 35 49 29 53 23 49 17 53 11 49 3 53Z"
                stroke="#14223b"
                strokeWidth="3"
                strokeLinejoin="round"
                fill="#fff"
              />
              <path d="M5 3H75" stroke="#e5e7eb" strokeWidth="6" />
              <text
                x="40"
                y="30"
                textAnchor="middle"
                fontFamily="Arial, sans-serif"
                fontWeight="bold"
                fontSize={token.length > 5 ? 14 : 20}
                fill="#14223b"
              >
                {token}
              </text>
              <path
                d="M19 39h42"
                stroke="#de621d"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </g>
          </svg>
          <path
            className="pickup-arrow"
            d="M132 53v30m-11-11 11 11 11-11"
            fill="none"
            stroke="#bd410d"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      <div>
        <strong>
          {t(needsHelp ? "Keep your token number" : "Collect your token")}
        </strong>
        <p>
          {t(
            needsHelp
              ? "Show this number to a staff member."
              : preview
                ? "Demo only. No paper token will print."
                : "Take your slip from the kiosk printer.",
          )}
        </p>
      </div>
    </div>
  );
}
