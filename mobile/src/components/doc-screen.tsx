import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import type { LegalSection } from '@/i18n/legal';

// Layar teks panjang (kebijakan privasi, syarat, tentang): daftar bagian berjudul.
export function DocScreen({ sections, header }: { sections: LegalSection[]; header?: ReactNode }) {
  return (
    <ThemedView style={styles.flex}>
      <ScrollView contentContainerStyle={styles.content}>
        {header}
        {sections.map((s) => (
          <View key={s.heading} style={styles.section}>
            <ThemedText type="smallBold">{s.heading}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {s.body}
            </ThemedText>
          </View>
        ))}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: Spacing.four,
    gap: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  section: { gap: Spacing.one },
});
