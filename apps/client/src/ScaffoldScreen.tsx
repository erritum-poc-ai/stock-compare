import { productName } from '@stock-compare/core/product';
import { Stack } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ScaffoldScreen() {
  return (
    <SafeAreaView style={styles.screen}>
      <Stack.Screen options={{ title: productName }} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <Text style={styles.label}>Development scaffold</Text>
          <Text accessibilityRole="header" style={styles.title}>
            {productName}
          </Text>
          <Text style={styles.body}>
            The app shell is ready for design review. It does not fetch or display market data.
          </Text>
          <Text style={styles.body}>For analysis only. No trading or investment advice.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f7fa' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  content: { alignSelf: 'center', width: '100%', maxWidth: 560, gap: 16 },
  label: { color: '#165a51', fontSize: 16, fontWeight: '700' },
  title: { color: '#172331', fontSize: 40, fontWeight: '700' },
  body: { color: '#364555', fontSize: 17 },
});
