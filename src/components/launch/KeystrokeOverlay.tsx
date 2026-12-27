import { useEffect, useRef, useState } from "react";
import { badgeLabel, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT } from "@/lib/keystrokeLabels";

/** How long a badge stays up before it fades out (matched by the CSS animation). */
export const BADGE_VISIBLE_MS = 1_300;

type BadgePlacement = "top-left" | "top-right" | "bottom-left" | "bottom-right";

interface KeystrokeBadge {
	id: number;
	label: string;
	/** How many times this same key was tapped before the badge faded: shown as an ×N. */
	repeat: number;
}

/** Modifier virtual keys, as a set the badge labels compose from. */
const MODIFIER_KEYS = new Set([VK_SHIFT, VK_CONTROL, VK_MENU, VK_LWIN, VK_RWIN]);

/** Modifier bit mask from the sampler: 1=Shift 2=Ctrl 4=Alt 8=Win. */
const MASK_TO_VK: readonly [number, number][] = [
	[1, VK_SHIFT],
	[2, VK_CONTROL],
	[4, VK_MENU],
	[8, VK_LWIN],
];

/**
 * The keystroke overlay: badges for the keys pressed while a take is live, in one of the
 * four corners of the display being recorded. Corners rather than centres because the
 * HUD bar and its popovers own the bottom middle, and because that is where the tools of
 * this kind put them (Keyviz "choose the side from the bottom", screenkey --position).
 * Keydowns arrive live from the Windows sampler's WH_KEYBOARD_LL hook
 * (`keystroke-overlay-key` via preload); nothing is shown when no take is running,
 * because the window itself only exists then.
 */
export function KeystrokeOverlay() {
	const [badges, setBadges] = useState<KeystrokeBadge[]>([]);
	const heldModifiers = useRef<Set<number>>(new Set());
	const nextBadgeId = useRef(1);
	// Read once on mount: the window is recreated for every take, so a change made
	// between takes is picked up by the next one without a live subscription.
	const [placement, setPlacement] = useState<BadgePlacement>("bottom-left");

	useEffect(() => {
		let cancelled = false;
		void window.electronAPI
			?.getRecordingPrefs?.()
			.then((prefs) => {
				if (cancelled || !prefs) return;
				const asked = prefs.keystrokeBadgePlacement;
				if (
					asked === "top-left" ||
					asked === "top-right" ||
					asked === "bottom-left" ||
					asked === "bottom-right"
				) {
					setPlacement(asked);
				}
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		const timers: ReturnType<typeof setTimeout>[] = [];

		const unsubscribe = window.electronAPI.onKeystrokeKey((vk, modifiers) => {
			// The sampler captures the modifier state at the key's event time and sends
			// it with every keydown. An explicit mask -- including 0 -- is authoritative:
			// Ctrl down, Ctrl up, then C arrives with mask 0 and must read as "C", not a
			// stale "Ctrl+C". Only a stream that omits the mask (an older helper) falls
			// back to locally accumulated modifier presses.
			const current = new Set<number>();
			if (modifiers === undefined) {
				for (const modVk of heldModifiers.current) current.add(modVk);
			} else {
				for (const [bit, modVk] of MASK_TO_VK) {
					if (modifiers & bit) current.add(modVk);
				}
			}
			const isModifier = MODIFIER_KEYS.has(vk);
			if (isModifier) {
				// Track standalone modifier presses for the no-mask fallback only.
				heldModifiers.current.add(vk);
				current.add(vk);
			}
			// Compose from the current set BEFORE a non-modifier releases it.
			const label = badgeLabel(vk, current);
			if (!isModifier) {
				heldModifiers.current.clear();
			}
			if (!label) return;

			// Tapping the same key again while its badge is still up does not stack a
			// second identical badge — two "Ctrl"s side by side read as one, which is
			// exactly how a double tap of a modifier came out invisible. It counts
			// instead: Ctrl, then Ctrl ×2, then Ctrl ×3. The badge gets a fresh id so the
			// fade animation restarts and the count is seen changing.
			const id = nextBadgeId.current++;
			setBadges((currentBadges) => {
				const last = currentBadges[currentBadges.length - 1];
				if (last && last.label === label) {
					return [...currentBadges.slice(0, -1), { id, label, repeat: last.repeat + 1 }];
				}
				return [...currentBadges.slice(-4), { id, label, repeat: 1 }];
			});
			timers.push(
				setTimeout(() => {
					setBadges((currentBadges) => currentBadges.filter((badge) => badge.id !== id));
				}, BADGE_VISIBLE_MS),
			);
		});

		return () => {
			unsubscribe();
			for (const timer of timers) clearTimeout(timer);
			heldModifiers.current.clear();
		};
	}, []);

	if (badges.length === 0) {
		return null;
	}

	const atTop = placement === "top-left" || placement === "top-right";
	const atRight = placement === "top-right" || placement === "bottom-right";

	return (
		<div
			className={`w-screen h-screen bg-transparent flex pointer-events-none select-none px-12 ${
				atTop ? "items-start pt-14" : "items-end pb-14"
			} ${atRight ? "justify-end" : "justify-start"}`}
		>
			{/* A corner, 48 px in from the side and 56 px from the edge: off the taskbar,
			    off the window borders, and clear of the HUD bar and its popovers, which
			    own the bottom middle. */}
			<div className="flex items-center gap-2">
				{badges.map((badge) => (
					<div key={badge.id} className="keystroke-badge">
						{badge.repeat > 1 ? `${badge.label} ×${badge.repeat}` : badge.label}
					</div>
				))}
			</div>
		</div>
	);
}
