// Server-only. These top-level collections have no Firestore rules, so only the
// Admin SDK can reach them: a landlord's settings are checked on every save.

import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { getAdminAuth } from '@/lib/firebase-admin';
import { isAnyAutomationOn, sanitizeAutomationSettings, type AutomationSettings } from './settings';

export const AUTOMATION_SETTINGS = 'automation_settings';
const AUTOMATION_SENDS = 'automation_sends';

/** Firestore's error code when a document being created already exists. */
const ALREADY_EXISTS = 6;

export async function loadAutomationSettings(db: Firestore, uid: string): Promise<{ settings: AutomationSettings; saved: boolean }> {
    const snapshot = await db.collection(AUTOMATION_SETTINGS).doc(uid).get();
    return { settings: sanitizeAutomationSettings(snapshot.data()), saved: snapshot.exists };
}

export async function storeAutomationSettings(db: Firestore, uid: string, input: unknown): Promise<AutomationSettings> {
    const settings = sanitizeAutomationSettings(input);
    await db.collection(AUTOMATION_SETTINGS).doc(uid).set({
        ...settings,
        // Lets the daily run find accounts with something switched on.
        active: isAnyAutomationOn(settings),
        uid,
        updatedAt: new Date().toISOString(),
    });
    return settings;
}

/**
 * Claims one automated message before it is sent. Creating the document fails if
 * it already exists, so two runs can never send the same message twice.
 */
export async function claimSend(
    db: Firestore,
    uid: string,
    subject: string,
    key: string
): Promise<DocumentReference | null> {
    const ref = db.collection(AUTOMATION_SENDS).doc(`${uid}_${subject}_${key}`);
    try {
        await ref.create({ uid, subject, key, status: 'sending', createdAt: new Date().toISOString() });
        return ref;
    } catch (error: any) {
        if (error?.code === ALREADY_EXISTS) return null;
        throw error;
    }
}

/** The landlord's own address, only once they have proved they own it. */
export async function verifiedOwnerEmail(uid: string): Promise<string | undefined> {
    try {
        const account = await getAdminAuth().getUser(uid);
        return account.emailVerified && account.email ? account.email : undefined;
    } catch {
        return undefined;
    }
}
