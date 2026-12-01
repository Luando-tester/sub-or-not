import React from "react";

export function SignalSealEmblem({ size = 40 }: { size?: number }): React.ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="24" cy="24" r="21" fill="#FCF9F2" stroke="#181613" strokeWidth="2.5" />
      <circle
        cx="24"
        cy="24"
        r="16.5"
        stroke="#C44229"
        strokeWidth="1.5"
        strokeDasharray="3 2.5"
      />
      <circle cx="22" cy="21" r="7.5" fill="#F5F0E6" stroke="#181613" strokeWidth="2.4" />
      <path
        d="M27.6 26.6L34.5 33.5"
        stroke="#181613"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M18.5 21C19.5 18.8 21.8 17.8 24 18.5"
        stroke="#C44229"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function FlameIcon({ size = 14 }: { size?: number }): React.ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12.5 2.5C12.5 2.5 18 7 18 13.2C18 17.1 15.3 20.5 12 20.5C8.7 20.5 6 17.3 6 13.5C6 11 7.3 8.8 8.7 7.4C8.8 9.2 9.8 10.3 11 10.7C10.5 7.8 11.4 4.8 12.5 2.5Z"
        fill="#B87D1E"
        stroke="#181613"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TrophyIcon({ size = 15 }: { size?: number }): React.ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 4H17V10C17 12.8 14.8 15 12 15C9.2 15 7 12.8 7 10V4Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M7 6H4V8.5C4 10.2 5.3 11.5 7 11.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M17 6H20V8.5C20 10.2 18.7 11.5 17 11.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 15V19M8.5 19H15.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function VolumeIcon({ muted, size = 15 }: { muted: boolean; size?: number }): React.ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 9.5H9L14 5V19L9 14.5H5V9.5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {muted ? (
        <path d="M17 9L21 15M21 9L17 15" stroke="#C44229" strokeWidth="2" strokeLinecap="round" />
      ) : (
        <path
          d="M17.5 8.5C19 10.2 19 13.8 17.5 15.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

export function ExternalArrowIcon({ size = 13 }: { size?: number }): React.ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14 5H19V10M19 5L10 14M18 14V18.5C18 19.3 17.3 20 16.5 20H5.5C4.7 20 4 19.3 4 18.5V7.5C4 6.7 4.7 6 5.5 6H10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
