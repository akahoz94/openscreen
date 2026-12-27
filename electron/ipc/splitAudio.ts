/**
 * Whether a take should write its microphone and system sound to their own files
 * beside the recording (the editor's two spare tracks).
 *
 * One rule, in one place, because two call sites have to agree on it: the helper
 * config that starts the stems, and the main process's own record of which files
 * that take is expected to produce. A stem needs all three — the switch, the
 * microphone, and the computer's sound: a microphone stem without the system
 * sound would only duplicate the mix, and neither stem exists if the pair is not
 * being recorded separately.
 */
export function wantsSplitAudio(
	splitAudioEnabled: boolean,
	audio: { microphone: { enabled: boolean }; system: { enabled: boolean } },
): boolean {
	return splitAudioEnabled && audio.microphone.enabled && audio.system.enabled;
}
