import { initializeApp, getApps, cert, getApp } from 'firebase-admin/app';
import { getAuth, Auth } from 'firebase-admin/auth';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import type { Tenant } from './types';

// Initialize Firebase Admin lazily
function getAdminApp() {
    if (getApps().length) return getApp();

    let serviceAccountKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;

    // Fallback: Check local env files if process.env isn't populated at runtime
    if (!serviceAccountKey && typeof window === 'undefined') {
        try {
            const fs = require('fs');
            const path = require('path');
            const envFiles = ['.env.local', '.env'];
            for (const envFile of envFiles) {
                const filePath = path.resolve(process.cwd(), envFile);
                if (fs.existsSync(filePath)) {
                    const content = fs.readFileSync(filePath, 'utf8');
                    const keyIndex = content.indexOf('FIREBASE_SERVICE_ACCOUNT_KEY=');
                    if (keyIndex !== -1) {
                        let raw = content.slice(keyIndex + 'FIREBASE_SERVICE_ACCOUNT_KEY='.length).trim();
                        if (raw.startsWith("'")) {
                            const closingIdx = raw.indexOf("'", 1);
                            serviceAccountKey = closingIdx !== -1 ? raw.slice(1, closingIdx) : raw.slice(1);
                        } else if (raw.startsWith('"')) {
                            const closingIdx = raw.indexOf('"', 1);
                            serviceAccountKey = closingIdx !== -1 ? raw.slice(1, closingIdx) : raw.slice(1);
                        } else {
                            const firstLine = raw.split('\n')[0];
                            serviceAccountKey = firstLine.trim();
                        }
                        if (serviceAccountKey) break;
                    }
                }
            }
        } catch (err) {
            console.warn('[Firebase Admin] Env fallback reading failed:', err);
        }
    }

    if (!serviceAccountKey) {
        throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY environment variable is missing.');
    }

    // Strip wrapping single or double quotes if present
    serviceAccountKey = serviceAccountKey.trim();
    if ((serviceAccountKey.startsWith("'") && serviceAccountKey.endsWith("'")) ||
        (serviceAccountKey.startsWith('"') && serviceAccountKey.endsWith('"'))) {
        serviceAccountKey = serviceAccountKey.slice(1, -1);
    }

    try {
        const serviceAccount = JSON.parse(serviceAccountKey);
        if (serviceAccount.private_key) {
            serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
        }
        return initializeApp({
            credential: cert(serviceAccount),
        });
    } catch (error: any) {
        throw new Error(`Firebase Admin initialization failed: ${error.message}`);
    }
}

export function isAdminConfigured(): boolean {
    try {
        getAdminApp();
        return true;
    } catch {
        return false;
    }
}

export function getAdminAuth(): Auth {
    getAdminApp();
    return getAuth();
}

export function getAdminDb(): Firestore {
    getAdminApp();
    return getFirestore();
}

// This file contains server-side helper functions for interacting with Firestore using the Admin SDK.

/**
 * Adds an incoming message to the appropriate user's message log.
 * @param db The Firestore admin instance.
 * @param uid The user's ID.
 * @param tenant The tenant who sent the message.
 * @param message The content of the message.
 * @param date The timestamp of the message.
 * @param providerId The ID from the messaging provider.
 */
export async function addIncomingMessageToLog(db: Firestore, uid: string, tenant: Tenant, message: string, date: string, providerId: string) {
    const logData = {
        id: providerId,
        providerId: providerId,
        tenantId: tenant.id,
        tenantName: tenant.name,
        message: message,
        date: date,
        method: 'SMS',
        direction: 'incoming',
        status: 'Received',
    };

    await db.collection('users').doc(uid).collection('messagelogs').doc(providerId).set(logData);
    console.log(`[Webhook] Stored incoming message for user ${uid}, tenant ${tenant.id}`);
}
