import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { AdminRole, UserRole } from './types';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export const BOOTSTRAPPED_SUPERADMIN_EMAIL = 'turok2soe@gmail.com';
export const BOOTSTRAPPED_ADMIN_EMAIL = BOOTSTRAPPED_SUPERADMIN_EMAIL;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Por favor verifica tu configuración de Firebase.');
      return false;
    }
    return true;
  }
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

export async function resolveUserRoleAndClaimInvite(
  user: User | null
): Promise<UserRole> {
  if (!user || !user.email || !user.emailVerified) {
    return 'customer';
  }

  const normalizedEmail = user.email.trim().toLowerCase();
  if (normalizedEmail === BOOTSTRAPPED_SUPERADMIN_EMAIL) {
    return 'superadmin';
  }

  try {
    const adminRef = doc(db, 'admins', user.uid);
    const adminSnap = await getDoc(adminRef);

    if (adminSnap.exists()) {
      const data = adminSnap.data();
      if (data.active === true) {
        return data.role === 'superadmin' ? 'superadmin' : 'admin';
      }
      return 'customer';
    }

    // Check if an active Superadmin invite exists for this verified Google email
    const invitesQuery = query(
      collection(db, 'admin_invites'),
      where('email', '==', normalizedEmail),
      where('active', '==', true)
    );
    const inviteSnap = await getDocs(invitesQuery);

    if (!inviteSnap.empty) {
      const inviteDoc = inviteSnap.docs[0];
      const inviteData = inviteDoc.data();
      const invitedRole: AdminRole =
        inviteData.role === 'superadmin' ? 'superadmin' : 'admin';

      await setDoc(adminRef, {
        uid: user.uid,
        email: normalizedEmail,
        name: (user.displayName || inviteData.name || 'Administrador').slice(0, 100),
        role: invitedRole,
        active: true,
        inviteId: inviteDoc.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return invitedRole;
    }

    return 'customer';
  } catch (err) {
    console.warn('No se pudo verificar rol administrativo:', err);
    return 'customer';
  }
}
