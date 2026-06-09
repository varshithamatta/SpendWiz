import { updateProfile } from 'firebase/auth';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebase';

export async function saveProfilePhoto(userId, photoDataUrl) {
  const photoURL = String(photoDataUrl || '').trim();
  if (!userId || !photoURL) throw new Error('Missing photo data.');

  const profileDoc = doc(db, 'userProfiles', userId);
  await setDoc(
    profileDoc,
    {
      userId,
      photoURL,
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );

  if (auth.currentUser && auth.currentUser.uid === userId) {
    await updateProfile(auth.currentUser, { photoURL });
  }
}

export function subscribeUserProfile(userId, onUpdate, onError) {
  const profileDoc = doc(db, 'userProfiles', userId);
  return onSnapshot(
    profileDoc,
    (snapshot) => {
      const data = snapshot.exists() ? snapshot.data() : {};
      onUpdate({ photoURL: data?.photoURL || '' });
    },
    onError
  );
}
