import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LanguageToggle } from '@/components/language-toggle';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing, Brand } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/hooks/use-theme';

const AVATAR = 88;

function MenuRow({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.menuRow, { borderTopColor: theme.backgroundSelected }, pressed && styles.pressed]}>
      <ThemedText style={styles.flex}>{label}</ThemedText>
      <ThemedText themeColor="textSecondary">›</ThemedText>
    </Pressable>
  );
}

export default function AccountScreen() {
  const { user, signOut, photoUri, setPhotoUri } = useAuth();
  const { t } = useLanguage();
  const theme = useTheme();
  const router = useRouter();
  const [photoError, setPhotoError] = useState('');

  async function pickPhoto() {
    setPhotoError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      if (!result.canceled) setPhotoUri(result.assets[0].uri);
    } catch {
      setPhotoError(t('account.photoError'));
    }
  }

  const initial = (user?.name || user?.email || '?').trim().charAt(0).toUpperCase();

  return (
    <ThemedView style={styles.flex}>
      <SafeAreaView style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">{t('account.title')}</ThemedText>

          <ThemedView type="backgroundElement" style={styles.profile}>
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={[styles.avatar, styles.avatarEmpty, { backgroundColor: theme.backgroundSelected }]}>
                <ThemedText style={styles.initial}>{initial}</ThemedText>
              </View>
            )}
            <ThemedText type="smallBold" style={styles.name}>
              {user?.name}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {user?.email}
            </ThemedText>
            {!!user && (
              <View style={[styles.roleBadge, user.role === 'operator' ? styles.roleOperator : styles.rolePassenger]}>
                <ThemedText type="smallBold" style={user.role === 'operator' ? styles.roleOperatorText : styles.rolePassengerText}>
                  {t(`account.role.${user.role}` as 'account.role.operator')}
                </ThemedText>
              </View>
            )}

            <View style={styles.photoActions}>
              <Pressable onPress={pickPhoto} style={styles.smallButton}>
                <ThemedText type="smallBold" style={styles.smallButtonText}>
                  {t('account.changePhoto')}
                </ThemedText>
              </Pressable>
              {!!photoUri && (
                <Pressable
                  onPress={() => setPhotoUri(null)}
                  style={[styles.smallButton, { backgroundColor: theme.backgroundSelected }]}>
                  <ThemedText type="smallBold">{t('account.removePhoto')}</ThemedText>
                </Pressable>
              )}
            </View>
            <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
              {t('account.photoNote')}
            </ThemedText>
            {!!photoError && (
              <ThemedText type="small" style={styles.errorText}>
                {photoError}
              </ThemedText>
            )}
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.languageRow}>
            <ThemedText style={styles.flex}>{t('account.language')}</ThemedText>
            <LanguageToggle />
          </ThemedView>

          <ThemedView type="backgroundElement" style={styles.menu}>
            <MenuRow label={t('account.report')} onPress={() => router.push('/account/report')} />
            <MenuRow label={t('account.privacy')} onPress={() => router.push('/account/privacy')} />
            <MenuRow label={t('account.terms')} onPress={() => router.push('/account/terms')} />
            <MenuRow label={t('account.about')} onPress={() => router.push('/account/about')} />
          </ThemedView>

          <Pressable
            onPress={() => {
              if (Platform.OS === 'web') {
                signOut();
                return;
              }
              Alert.alert(t('account.logoutTitle'), t('account.logoutBody'), [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('account.logout'), style: 'destructive', onPress: signOut },
              ]);
            }}
            style={({ pressed }) => [styles.logout, pressed && styles.pressed]}>
            <ThemedText style={styles.logoutText}>{t('account.logout')}</ThemedText>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: Spacing.four,
    paddingTop: Spacing.five,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  profile: { borderRadius: 22, padding: Spacing.four, gap: Spacing.two, alignItems: 'center', borderWidth: 1, borderColor: '#E9DFC8', backgroundColor: '#FFFFFF', shadowColor: '#463711', shadowOpacity: 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, marginBottom: Spacing.two },
  avatarEmpty: { alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 36, lineHeight: 44, fontWeight: 700 },
  name: { fontSize: 18, lineHeight: 24 },
  roleBadge: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: Spacing.three },
  rolePassenger: { backgroundColor: '#E3F4E6' },
  rolePassengerText: { color: '#1B7F3A' },
  roleOperator: { backgroundColor: '#FFF1C7' },
  roleOperatorText: { color: '#8A5A00' },
  photoActions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  smallButton: {
    backgroundColor: Brand.mustard,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: Spacing.three,
  },
  smallButtonText: { color: Brand.charcoal },
  center: { textAlign: 'center' },
  errorText: { color: '#B3261E', textAlign: 'center' },
  languageRow: {
    borderRadius: 18,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  menu: { borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: '#E9DFC8', backgroundColor: '#FFFFFF', shadowColor: '#463711', shadowOpacity: 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.four,
    minHeight: 60,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  logout: {
    backgroundColor: '#D93025',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logoutText: { color: '#ffffff', fontWeight: 700 },
  pressed: { opacity: 0.7 },
});
