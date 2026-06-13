import { useEffect, useMemo, useState } from 'react';
import { Alert, Image, Pressable, SafeAreaView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { saveProfilePhoto, subscribeUserProfile } from '../services/profile';
import { useLanguage } from '../context/LanguageContext';
import { screenTopPadding } from '../theme/layout';

export default function EditProfileScreen({ navigation }) {
  const { user } = useAuth();
  const { hasUnread } = useNotifications();
  const { t } = useLanguage();
  const [photoFailed, setPhotoFailed] = useState(false);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [username, setUsername] = useState(user?.displayName || t('common.user'));
  const [phone, setPhone] = useState('+44 555 5555 55');
  const [email, setEmail] = useState(user?.email || 'example@example.com');
  const [pushEnabled, setPushEnabled] = useState(true);
  const [darkMode, setDarkMode] = useState(false);

  const idText = user?.uid ? `${t('editProfile.idLabel')}: ${user.uid.slice(0, 8)}` : `${t('editProfile.idLabel')}: 25030024`;
  const photoUrl = useMemo(() => {
    const providerPhoto = user?.providerData?.find((item) => item?.photoURL)?.photoURL;
    const raw = profilePhotoUrl || user?.photoURL || providerPhoto || user?.reloadUserInfo?.photoUrl || '';
    return String(raw || '').replace('http://', 'https://').trim();
  }, [user, profilePhotoUrl]);

  useEffect(() => {
    setPhotoFailed(false);
  }, [photoUrl]);

  useEffect(() => {
    if (!user?.uid) return undefined;
    const unsubscribe = subscribeUserProfile(
      user.uid,
      (profile) => setProfilePhotoUrl(profile.photoURL || ''),
      () => {}
    );
    return unsubscribe;
  }, [user?.uid]);

  const buildDataUrl = (asset) => {
    if (!asset?.base64) return '';
    const mime = asset?.mimeType || 'image/jpeg';
    return `data:${mime};base64,${asset.base64}`;
  };

  const savePickedPhoto = async (result) => {
    if (result.canceled) return;
    const asset = result.assets?.[0];
    const dataUrl = buildDataUrl(asset);
    if (!dataUrl) {
      Alert.alert(t('editProfile.uploadFailed'), t('editProfile.imageDataUnavailable'));
      return;
    }
    if (dataUrl.length > 900000) {
      Alert.alert(t('editProfile.imageTooLarge'), t('editProfile.imageTooLargeMessage'));
      return;
    }
    if (!user?.uid) return;

    setUploadingPhoto(true);
    try {
      await saveProfilePhoto(user.uid, dataUrl);
      setProfilePhotoUrl(dataUrl);
      Alert.alert(t('editProfile.success'), t('editProfile.photoUpdated'));
    } catch (error) {
      Alert.alert(t('editProfile.uploadFailed'), error.message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleTakePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t('editProfile.permissionRequired'), t('editProfile.cameraPermission'));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
      base64: true,
    });
    await savePickedPhoto(result);
  };

  const handleUploadPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t('editProfile.permissionRequired'), t('editProfile.galleryPermission'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
      base64: true,
    });
    await savePickedPhoto(result);
  };

  const onCameraPress = () => {
    Alert.alert(t('editProfile.profilePhoto'), t('editProfile.chooseOption'), [
      { text: t('editProfile.takePhoto'), onPress: handleTakePhoto },
      { text: t('editProfile.uploadPhoto'), onPress: handleUploadPhoto },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  const onUpdate = () => {
    Alert.alert(t('editProfile.updated'), t('editProfile.updateReady'));
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.top}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={22} color="#eafff9" />
          </Pressable>
          <Text style={styles.header}>{t('editProfile.title')}</Text>
          <View style={styles.notifyCircle}>
            <Ionicons name="notifications-outline" size={16} color="#1f3d3a" />
            {hasUnread ? <View style={styles.notificationBadge} /> : null}
          </View>
        </View>
      </View>

      <View style={styles.sheet}>
        <View style={styles.avatarWrap}>
          <View style={styles.avatarFrame}>
            {photoUrl && !photoFailed ? (
              <Image source={{ uri: photoUrl }} style={styles.avatar} onError={() => setPhotoFailed(true)} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarInitial}>{username.charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <Pressable style={styles.cameraBadge} onPress={onCameraPress} disabled={uploadingPhoto} hitSlop={10}>
              <Ionicons name="camera-outline" size={16} color="#0b3d37" />
            </Pressable>
          </View>
          <Text style={styles.name}>{username}</Text>
          <Text style={styles.userId}>{idText}</Text>
          {uploadingPhoto ? <Text style={styles.uploadingText}>{t('editProfile.uploadingPhoto')}</Text> : null}
        </View>

        <View style={styles.form}>
          <Text style={styles.sectionTitle}>{t('editProfile.accountSettings')}</Text>

          <Text style={styles.label}>{t('editProfile.username')}</Text>
          <TextInput style={styles.input} value={username} onChangeText={setUsername} />

          <Text style={styles.label}>{t('editProfile.phone')}</Text>
          <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />

          <Text style={styles.label}>{t('editProfile.emailAddress')}</Text>
          <TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" />

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{t('editProfile.pushNotifications')}</Text>
            <Switch
              value={pushEnabled}
              onValueChange={setPushEnabled}
              trackColor={{ false: '#b6ddd1', true: '#19c8a8' }}
              thumbColor="#ffffff"
            />
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{t('editProfile.turnDarkTheme')}</Text>
            <Switch
              value={darkMode}
              onValueChange={setDarkMode}
              trackColor={{ false: '#b6ddd1', true: '#19c8a8' }}
              thumbColor="#ffffff"
            />
          </View>

          <Pressable style={styles.updateBtn} onPress={onUpdate}>
            <Text style={styles.updateText}>{t('editProfile.updateProfile')}</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#13c8a4',
    paddingTop: screenTopPadding,
  },
  top: {
    paddingHorizontal: 22,
    paddingTop: 42,
    paddingBottom: 82,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  header: {
    color: '#052d2b',
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
  },
  notifyCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#e4f6ee',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notificationBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#ef4444',
  },
  sheet: {
    flex: 1,
    backgroundColor: '#dbe8df',
    borderTopLeftRadius: 44,
    borderTopRightRadius: 44,
    paddingHorizontal: 26,
    paddingTop: 86,
  },
  avatarWrap: {
    position: 'absolute',
    top: -50,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 57,
  },
  avatarFrame: {
    position: 'relative',
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallback: {
    backgroundColor: '#8cb3c8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: '#ffffff',
    fontSize: 40,
    fontFamily: 'Inter_700Bold',
  },
  cameraBadge: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#20cfab',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#dbe8df',
    zIndex: 10,
  },
  name: {
    marginTop: 10,
    color: '#0c2f2d',
    fontSize: 20,
    fontFamily: 'Inter_700Bold',
  },
  userId: {
    marginTop: 2,
    color: '#4a6664',
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  uploadingText: {
    marginTop: 6,
    color: '#0b63d4',
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  form: {
    marginTop: 45,
  },
  sectionTitle: {
    color: '#123a36',
    fontSize: 20,
    fontFamily: 'Inter_700Bold',
    marginBottom: 12,
  },
  label: {
    color: '#153d39',
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    height: 40,
    borderRadius: 10,
    backgroundColor: '#cde4d5',
    paddingHorizontal: 14,
    color: '#153d39',
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
  },
  switchRow: {
    marginTop: 25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchLabel: {
    color: '#153d39',
    fontSize: 15,
    fontFamily: 'Inter_500Medium',
  },
  updateBtn: {
    marginTop: 30,
    alignSelf: 'center',
    backgroundColor: '#11c5a0',
    borderRadius: 25,
    paddingHorizontal: 30,
    paddingVertical: 9,
  },
  updateText: {
    color: '#063834',
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
  },
});

