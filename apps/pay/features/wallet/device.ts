import { Platform } from 'react-native'

/**
 * True on a Solana Seeker phone, read from the Android build constants as Solana Mobile's docs show.
 * It can be spoofed, so it only changes wording; nothing that matters for money depends on it.
 */
export const isSeeker = Platform.OS === 'android' && (Platform.constants as { Model?: string }).Model === 'Seeker'
