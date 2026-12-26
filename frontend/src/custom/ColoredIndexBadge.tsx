import { IconX } from "@tabler/icons-react";
import type { CSSProperties } from "react";
import { ct } from "./i18n";
import { getContrastTextColor, sanitizeHexColor } from "./types";

interface ColoredIndexBadgeProps {
	text: string;
	color: string;
	onClick?: () => void;
	onRemove?: () => void;
	active?: boolean;
	size?: "sm" | "md";
	title?: string;
}

export function ColoredIndexBadge({
	text,
	color,
	onClick,
	onRemove,
	active = false,
	size = "sm",
	title,
}: ColoredIndexBadgeProps) {
	const bg = sanitizeHexColor(color);
	const fg = getContrastTextColor(bg);

	const style: CSSProperties = {
		backgroundColor: bg,
		color: fg,
		border: active ? `2px solid ${fg}` : "1px solid rgba(0, 0, 0, 0.08)",
		boxShadow: active ? `0 0 0 2px ${bg}55` : undefined,
		fontSize: size === "sm" ? "0.72rem" : "0.78rem",
		lineHeight: 1.2,
		fontWeight: 600,
		letterSpacing: "0.01em",
		padding: size === "sm" ? "0.2rem 0.48rem" : "0.28rem 0.6rem",
		borderRadius: "999px",
		display: "inline-flex",
		alignItems: "center",
		gap: "0.25rem",
		whiteSpace: "nowrap",
		cursor: onClick ? "pointer" : "default",
		transition: "opacity 0.15s ease, transform 0.1s ease",
	};

	if (onClick && !onRemove) {
		return (
			<button
				type="button"
				className="border-0"
				style={style}
				title={title ?? text}
				aria-pressed={active}
				onClick={onClick}
			>
				<span>{text}</span>
			</button>
		);
	}

	return (
		<span style={style} title={title ?? text}>
			{onClick ? (
				<button
					type="button"
					className="p-0 border-0 bg-transparent"
					style={{ color: fg, font: "inherit", cursor: "pointer" }}
					onClick={onClick}
				>
					{text}
				</button>
			) : (
				<span>{text}</span>
			)}
			{onRemove ? (
				<button
					type="button"
					className="p-0 border-0 bg-transparent d-inline-flex align-items-center"
					style={{ color: fg, opacity: 0.85, cursor: "pointer" }}
					aria-label={ct("indexes.remove", { text })}
					onClick={onRemove}
				>
					<IconX size={12} />
				</button>
			) : null}
		</span>
	);
}
