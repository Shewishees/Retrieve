import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type FacetIconKey =
  | "domain"
  | "run_to_failure"
  | "task"
  | "signal"
  | "size_tier"
  | "verification_status"
  | "custodian";

interface SvgFrameProps {
  className?: string;
  children: ReactNode;
}

function SvgFrame({ className, children }: SvgFrameProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={cn("h-4 w-4 shrink-0", className)}
    >
      {children}
    </svg>
  );
}

/** PHM 领域双色工程图标：电芯电极 / 涡扇进气叶片 / 滚动轴承剖面 / 精密齿轮 */
export function DomainIcon({ domain, className }: { domain: string; className?: string }) {
  if (domain.includes("电池")) {
    return (
      <SvgFrame className={className}>
        {/* Battery cell body + positive cap */}
        <rect
          x="5.2"
          y="4.2"
          width="9.6"
          height="13.2"
          rx="2.1"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path
          d="M8.1 2.5h3.8"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        {/* Electrode stack / charge bar */}
        <path
          d="M7.8 8.3h4.4M7.8 11.1h4.4M7.8 13.9h2.8"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </SvgFrame>
    );
  }

  if (domain.includes("发动")) {
    return (
      <SvgFrame className={className}>
        {/* Turbofan intake casing + nose cone + 6 blades */}
        <circle
          cx="10"
          cy="10"
          r="7.4"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <circle
          cx="10"
          cy="10"
          r="2.4"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M10 7.5C10.9 5.5 12 4.1 13.2 3.4M12.2 8.7C14.1 8.5 15.8 8.8 16.9 9.5M12.2 11.3C13.3 13 13.7 14.8 13.5 16.3M10 12.5C9.1 14.5 8 15.9 6.8 16.6M7.8 11.3C5.9 11.5 4.2 11.2 3.1 10.5M7.8 8.7C6.7 7 6.3 5.2 6.5 3.7"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinecap="round"
        />
      </SvgFrame>
    );
  }

  if (domain.includes("轴")) {
    return (
      <SvgFrame className={className}>
        {/* Rolling bearing raceway ring + 6 balls */}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M10 2.6a7.4 7.4 0 1 0 0 14.8 7.4 7.4 0 0 0 0-14.8Zm0 4.3a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2Z"
          fill="currentColor"
          fillOpacity="0.18"
        />
        <circle cx="10" cy="10" r="7.4" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="10" cy="10" r="3.1" stroke="currentColor" strokeWidth="1.5" />
        {/* 6 evenly spaced balls at radius 5.25 */}
        <circle cx="10" cy="4.75" r="0.95" fill="currentColor" />
        <circle cx="14.55" cy="7.38" r="0.95" fill="currentColor" />
        <circle cx="14.55" cy="12.62" r="0.95" fill="currentColor" />
        <circle cx="10" cy="15.25" r="0.95" fill="currentColor" />
        <circle cx="5.45" cy="12.62" r="0.95" fill="currentColor" />
        <circle cx="5.45" cy="7.38" r="0.95" fill="currentColor" />
      </SvgFrame>
    );
  }

  // Fallback: Precision gear / industrial component
  return (
    <SvgFrame className={className}>
      <circle
        cx="10"
        cy="10"
        r="5.1"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <circle cx="10" cy="10" r="2.1" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M10 2.5v2.2M10 15.3v2.2M2.5 10h2.2M15.3 10h2.2M4.7 4.7l1.55 1.55M13.75 13.75l1.55 1.55M15.3 4.7l-1.55 1.55M6.25 13.75L4.7 15.3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </SvgFrame>
  );
}

/** 数据退化 / 采集形态图标 */
export function RtfIcon({ rtf, className }: { rtf: string; className?: string }) {
  if (rtf === "yes") {
    return (
      <SvgFrame className={className}>
        {/* Monotonic degradation curve + shaded area + dashed threshold */}
        <path
          d="M3.2 5.2C7.4 5.4 11.4 7.6 15.8 14.3L15.8 15.6H3.2V5.2Z"
          fill="currentColor"
          fillOpacity="0.18"
        />
        <path
          d="M3.2 5.2C7.4 5.4 11.4 7.6 15.8 14.3"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <circle cx="15.8" cy="14.3" r="1.35" fill="currentColor" />
        <path
          d="M3 16.5h14"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeDasharray="2.2 2.2"
        />
      </SvgFrame>
    );
  }

  if (rtf === "partial") {
    return (
      <SvgFrame className={className}>
        {/* Solid partial evolution + node dot + dashed extrapolation */}
        <path
          d="M3.2 6.2C6 6.4 8.2 7.5 10.2 9.5L10.2 15.5H3.2V6.2Z"
          fill="currentColor"
          fillOpacity="0.18"
        />
        <path
          d="M3.2 6.2C6 6.4 8.2 7.5 10.2 9.5"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M11.6 10.9C13.3 12.6 14.9 14.1 16.7 15.2"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray="2 2.2"
        />
        <circle cx="10.2" cy="9.5" r="1.6" fill="currentColor" />
        <path
          d="M3 16.2h14"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeOpacity="0.65"
        />
      </SvgFrame>
    );
  }

  if (rtf === "no") {
    return (
      <SvgFrame className={className}>
        {/* Discrete fault snapshot spike inside subtle frame */}
        <rect
          x="3"
          y="3.8"
          width="14"
          height="12.4"
          rx="2.6"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M5 12h2.7l1.3-5.2 1.8 6.4 1.3-2.9 1 1.7H15"
          stroke="currentColor"
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </SvgFrame>
    );
  }

  // unknown
  return (
    <SvgFrame className={className}>
      <circle
        cx="10"
        cy="10"
        r="6.8"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="2.4 2.2"
      />
      <path
        d="M8.5 8.1a1.65 1.65 0 0 1 3.1.6c0 1.05-1.45 1.35-1.55 2.45"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <circle cx="10.05" cy="13.65" r="0.85" fill="currentColor" />
    </SvgFrame>
  );
}

/** 12 类 PHM 受控任务类型图标 */
export function TaskIcon({ task, className }: { task: string; className?: string }) {
  switch (task) {
    case "RUL预测":
      return (
        <SvgFrame className={className}>
          <path
            d="M3.2 5.4C6.5 5.8 9.6 8 12.6 12.8L12.6 15.8H3.2V5.4Z"
            fill="currentColor"
            fillOpacity="0.18"
          />
          <path
            d="M3.2 5.4C6.5 5.8 9.6 8 12.6 12.8"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M15.6 4.2v11.8M12.6 12.8l3 2.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="1.8 1.8"
          />
          <circle cx="12.6" cy="12.8" r="1.45" fill="currentColor" />
        </SvgFrame>
      );

    case "退化建模":
      return (
        <SvgFrame className={className}>
          <path
            d="M3.5 14.5C7 14.2 10.5 11.4 16.3 5.4V15.5H3.5V14.5Z"
            fill="currentColor"
            fillOpacity="0.18"
          />
          <path
            d="M3.5 14.5C7 14.2 10.5 11.4 16.3 5.4"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="5.4" cy="12.5" r="1.2" fill="currentColor" />
          <circle cx="10.2" cy="12.1" r="1.2" fill="currentColor" />
          <circle cx="13.8" cy="7.3" r="1.2" fill="currentColor" />
        </SvgFrame>
      );

    case "SOH估计":
      return (
        <SvgFrame className={className}>
          <path
            d="M10 2.7l5.8 2.2v4.6c0 3.7-2.45 6.6-5.8 7.8-3.35-1.2-5.8-4.1-5.8-7.8V4.9L10 2.7Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M6.4 10h2l1.1-2.5 1.4 4.6 1-2.1h1.7"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </SvgFrame>
      );

    case "SOC估计":
      return (
        <SvgFrame className={className}>
          <rect
            x="3.6"
            y="6"
            width="11.4"
            height="8"
            rx="2"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M16.6 8.3v3.4"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <rect
            x="5.4"
            y="7.8"
            width="2.4"
            height="4.4"
            rx="0.6"
            fill="currentColor"
          />
          <rect
            x="8.7"
            y="7.8"
            width="2.4"
            height="4.4"
            rx="0.6"
            fill="currentColor"
            fillOpacity="0.45"
          />
        </SvgFrame>
      );

    case "早期循环寿命预测":
      return (
        <SvgFrame className={className}>
          <path
            d="M3.2 5.8C6 5.9 8.6 6.4 10.6 7.4"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <path
            d="M11.8 8.3c2.2 1.4 3.8 3.6 5.1 6.7"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeDasharray="2 2"
          />
          <circle
            cx="7.2"
            cy="7"
            r="3.8"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M9.9 9.7l3.2 3.2"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </SvgFrame>
      );

    case "健康指标/状态评估":
      return (
        <SvgFrame className={className}>
          <path
            d="M3.4 13.8a6.8 6.8 0 0 1 13.2 0Z"
            fill="currentColor"
            fillOpacity="0.18"
          />
          <path
            d="M3.4 13.8a6.8 6.8 0 0 1 13.2 0"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <path
            d="M10 13.8l3.2-4.2"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <circle cx="10" cy="13.8" r="1.4" fill="currentColor" />
          <path d="M3 15.8h14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </SvgFrame>
      );

    case "故障诊断":
      return (
        <SvgFrame className={className}>
          <circle
            cx="11.6"
            cy="7.6"
            r="4.2"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M4.2 15.8v-4.2M7.8 15.8v-2.6M11.6 15.8V5.6M15.4 15.8v-3.5"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <circle cx="11.6" cy="7.6" r="1.15" fill="currentColor" />
        </SvgFrame>
      );

    case "异常检测":
      return (
        <SvgFrame className={className}>
          <path
            d="M2.8 13.4H7l2-7.8 2.2 10 1.7-2.2h4.3"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx="9"
            cy="5.6"
            r="2.2"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.35"
          />
        </SvgFrame>
      );

    case "迁移学习/域泛化":
      return (
        <SvgFrame className={className}>
          <circle
            cx="6.8"
            cy="12"
            r="3.8"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <circle
            cx="13.2"
            cy="12"
            r="3.8"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M6.8 6.4C8.4 4.2 11.6 4.2 13.4 6.2"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="round"
          />
          <path
            d="M11.6 6.3h2.1V4.2"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </SvgFrame>
      );

    case "不确定性量化":
      return (
        <SvgFrame className={className}>
          <path
            d="M3 11.4C6.5 6.8 11.5 6.6 17 5.2v6.2C11.8 12.6 6.8 13 3 15.2v-3.8Z"
            fill="currentColor"
            fillOpacity="0.2"
          />
          <path
            d="M3 13.3C6.8 9.9 11.8 9.7 17 8.3"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <path
            d="M3 11.3C6.6 6.8 11.6 6.6 17 5.2M3 15.2C6.8 12.9 11.8 12.6 17 11.4"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeDasharray="1.8 1.8"
          />
        </SvgFrame>
      );

    case "系统辨识/数字孪生":
      return (
        <SvgFrame className={className}>
          <rect
            x="3.2"
            y="6.4"
            width="7.8"
            height="7.8"
            rx="1.6"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.55"
          />
          <rect
            x="9"
            y="4.2"
            width="7.8"
            height="7.8"
            rx="1.6"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeDasharray="2.2 2"
          />
          <path
            d="M7.1 10.3h5.8"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </SvgFrame>
      );

    case "维护决策/机队管理":
      return (
        <SvgFrame className={className}>
          <rect
            x="3.4"
            y="4"
            width="13.2"
            height="12"
            rx="2.3"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.55"
          />
          <path
            d="M6.3 8h7.4M6.3 11.8h4.2"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="round"
          />
          <circle cx="13.5" cy="11.8" r="1.4" fill="currentColor" />
        </SvgFrame>
      );

    default:
      return (
        <SvgFrame className={className}>
          <polygon
            points="10,2.8 16.2,6.4 16.2,13.6 10,17.2 3.8,13.6 3.8,6.4"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="10" r="1.6" fill="currentColor" />
        </SvgFrame>
      );
  }
}

/** 10 类 PHM 受控物理信号模态图标 */
export function SignalIcon({ signal, className }: { signal: string; className?: string }) {
  switch (signal) {
    case "电压/电流":
      return (
        <SvgFrame className={className}>
          <path
            d="M11.3 2.8L5.6 10.7h4.2L8.7 17.2l5.7-7.9h-4.2l1.1-6.5Z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinejoin="round"
          />
        </SvgFrame>
      );

    case "容量/内阻":
      return (
        <SvgFrame className={className}>
          <rect
            x="3.2"
            y="4"
            width="5"
            height="12"
            rx="1.2"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M9.8 10h1.4l1.1-3.2 1.6 6.4 1.6-6.4 1.1 3.2H18"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </SvgFrame>
      );

    case "EIS阻抗":
      return (
        <SvgFrame className={className}>
          {/* Nyquist semicircle + 45-degree Warburg tail + axes */}
          <path
            d="M4.2 15.2a4.4 4.4 0 0 1 8.8 0Z"
            fill="currentColor"
            fillOpacity="0.2"
          />
          <path
            d="M3.2 3.5v12.2h13.8"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M4.6 15.4a4.2 4.2 0 0 1 8.4 0l3.5-4.3"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </SvgFrame>
      );

    case "温度":
      return (
        <SvgFrame className={className}>
          <path
            d="M10 11.2V4.6a1.9 1.9 0 0 0-3.8 0v6.6a3.3 3.3 0 1 0 3.8 0Z"
            transform="translate(1.9, 0)"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="14" r="1.45" fill="currentColor" />
          <path
            d="M10 12.6V8.2M13.5 5.4h2M13.5 8h1.5"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeLinecap="round"
          />
        </SvgFrame>
      );

    case "气路/热力学参数":
      return (
        <SvgFrame className={className}>
          <path
            d="M3 6.5c2.2-1.4 4.4-1.4 6.6 0s4.4 1.4 6.6 0M3 10.2c2.2-1.4 4.4-1.4 6.6 0s4.4 1.4 6.6 0M3 13.9c2.2-1.4 4.4-1.4 6.6 0s4.4 1.4 6.6 0"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </SvgFrame>
      );

    case "缸压/排放/扭振":
      return (
        <SvgFrame className={className}>
          <path
            d="M3 14.8h2.6c1.5 0 2.3-9.2 4.1-9.2 1.8 0 2.5 6.8 4.1 6.8H17v2.4H3Z"
            fill="currentColor"
            fillOpacity="0.2"
          />
          <path
            d="M3 14.8h2.6c1.5 0 2.3-9.2 4.1-9.2 1.8 0 2.5 6.8 4.1 6.8H17"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </SvgFrame>
      );

    case "振动加速度":
      return (
        <SvgFrame className={className}>
          <path
            d="M2.6 10h2.1l1.2-3.4 1.5 6.8 1.7-8.2 1.8 9.6 1.7-7.4 1.3 4.8 1.2-2.2h2.3"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </SvgFrame>
      );

    case "电机电流":
      return (
        <SvgFrame className={className}>
          <path
            d="M2.8 10c1.4-4 3-4 4.4 0s3 4 4.4 0 3-4 4.4 0"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M4.2 10c1.4 4 3 4 4.4 0s3-4 4.4 0 3 4 4.4 0"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeOpacity="0.55"
            strokeLinecap="round"
          />
        </SvgFrame>
      );

    case "转速":
      return (
        <SvgFrame className={className}>
          <circle
            cx="10"
            cy="10"
            r="4.2"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <path
            d="M15.4 6.6A6.8 6.8 0 1 0 16.6 11"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <path
            d="M13 6.8h2.8V4"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="10" r="1.5" fill="currentColor" />
        </SvgFrame>
      );

    case "载荷/扭矩/功率":
      return (
        <SvgFrame className={className}>
          <rect
            x="7.4"
            y="7.4"
            width="5.2"
            height="5.2"
            rx="1.1"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M5.2 6.8a6.8 6.8 0 0 1 9.6 0M14.8 13.2a6.8 6.8 0 0 1-9.6 0"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="round"
          />
          <path
            d="M13.3 6.9h1.9V5M6.7 13.1H4.8V15"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </SvgFrame>
      );

    default:
      return (
        <SvgFrame className={className}>
          <path
            d="M3 10h2.5l2-4.5 2.8 9 2.5-6.2 1.7 1.7H17"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </SvgFrame>
      );
  }
}

/** 体积规模图标 */
export function SizeTierIcon({ tier, className }: { tier: string; className?: string }) {
  if (tier === "light") {
    return (
      <SvgFrame className={className}>
        <ellipse
          cx="10"
          cy="10"
          rx="6"
          ry="2.5"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="1.55"
        />
        <path d="M4 10v2.4c0 1.38 2.69 2.5 6 2.5s6-1.12 6-2.5V10" stroke="currentColor" strokeWidth="1.55" />
      </SvgFrame>
    );
  }

  if (tier === "medium") {
    return (
      <SvgFrame className={className}>
        <ellipse
          cx="10"
          cy="6.8"
          rx="5.8"
          ry="2.2"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="1.55"
        />
        <path
          d="M4.2 6.8v3.1c0 1.22 2.6 2.2 5.8 2.2s5.8-.98 5.8-2.2V6.8"
          stroke="currentColor"
          strokeWidth="1.55"
        />
        <path
          d="M4.2 9.9v3.2c0 1.22 2.6 2.2 5.8 2.2s5.8-.98 5.8-2.2V9.9"
          stroke="currentColor"
          strokeWidth="1.55"
        />
      </SvgFrame>
    );
  }

  if (tier === "large") {
    return (
      <SvgFrame className={className}>
        <ellipse
          cx="10"
          cy="5.4"
          rx="5.8"
          ry="2"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.55"
        />
        <path
          d="M4.2 5.4v2.9c0 1.1 2.6 2 5.8 2s5.8-.9 5.8-2V5.4M4.2 8.3v3c0 1.1 2.6 2 5.8 2s5.8-.9 5.8-2v-3M4.2 11.3v3c0 1.1 2.6 2 5.8 2s5.8-.9 5.8-2v-3"
          stroke="currentColor"
          strokeWidth="1.55"
        />
      </SvgFrame>
    );
  }

  if (tier === "xlarge") {
    return (
      <SvgFrame className={className}>
        <rect
          x="3.2"
          y="3.5"
          width="13.6"
          height="4"
          rx="1.1"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <rect
          x="3.2"
          y="8.4"
          width="13.6"
          height="4"
          rx="1.1"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <rect
          x="3.2"
          y="13.3"
          width="13.6"
          height="3.6"
          rx="1.1"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <circle cx="5.5" cy="5.5" r="0.7" fill="currentColor" />
        <circle cx="5.5" cy="10.4" r="0.7" fill="currentColor" />
      </SvgFrame>
    );
  }

  // unknown
  return (
    <SvgFrame className={className}>
      <ellipse
        cx="10"
        cy="10"
        rx="6"
        ry="2.6"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeDasharray="2.2 2"
      />
    </SvgFrame>
  );
}

/** 实测剖析状态图标 */
export function VerificationIcon({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  if (status === "profiled") {
    return (
      <SvgFrame className={className}>
        <rect
          x="3"
          y="3.5"
          width="14"
          height="13"
          rx="3.2"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.55"
        />
        <path
          d="M5.6 10.6h1.6l1.3-3.4 1.6 5.2 1.4-2.8 1 1h1.9"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </SvgFrame>
    );
  }

  if (status === "downloaded") {
    return (
      <SvgFrame className={className}>
        <circle
          cx="10"
          cy="10"
          r="6.8"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="1.55"
        />
        <path
          d="M10 6.5v3.8l2.4 1.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </SvgFrame>
    );
  }

  if (status === "failed") {
    return (
      <SvgFrame className={className}>
        <path
          d="M10 3.2L17 15.8H3L10 3.2Z"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.55"
          strokeLinejoin="round"
        />
        <path d="M10 8v3.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="10" cy="13.6" r="0.85" fill="currentColor" />
      </SvgFrame>
    );
  }

  // metadata_only or fallback
  return (
    <SvgFrame className={className}>
      <path
        d="M5 3.2h6.8l3.2 3.2v10.4a1.2 1.2 0 0 1-1.2 1.2H5a1.2 1.2 0 0 1-1.2-1.2V4.4A1.2 1.2 0 0 1 5 3.2Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
      <path
        d="M11.6 3.2v3.4H15M6.8 10h6.4M6.8 13h4.2"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    </SvgFrame>
  );
}

/** 原表负责人：紧凑暖纸首字微头像徽章 */
export function CustodianAvatar({ name, className }: { name: string; className?: string }) {
  const trimmed = name.trim();
  const initial = trimmed ? Array.from(trimmed)[0] : "?";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-recessed)] text-[0.625rem] font-medium leading-none text-[var(--text-secondary)]",
        className
      )}
    >
      {initial}
    </span>
  );
}

/** 全站分面维度与取值统一微图标路由 */
export function FacetOptionIcon({
  facetKey,
  value,
  className,
}: {
  facetKey: FacetIconKey;
  value: string;
  className?: string;
}) {
  switch (facetKey) {
    case "domain":
      return <DomainIcon domain={value} className={className} />;
    case "run_to_failure":
      return <RtfIcon rtf={value} className={className} />;
    case "task":
      return <TaskIcon task={value} className={className} />;
    case "signal":
      return <SignalIcon signal={value} className={className} />;
    case "size_tier":
      return <SizeTierIcon tier={value} className={className} />;
    case "verification_status":
      return <VerificationIcon status={value} className={className} />;
    case "custodian":
      return <CustodianAvatar name={value} className={className} />;
    default:
      return null;
  }
}
