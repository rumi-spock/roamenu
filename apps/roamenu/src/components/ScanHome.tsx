import { I18nManager, Image, Text, TouchableOpacity, View } from 'react-native';
import type { SavedScan } from '../saved-scan';
import { resolveScanImageUri } from '../scan-images';
import { colors, styles } from '../styles';
import type { AppText } from '@roamenu/shared-utils/app-text';
import { HowItWorksPreview, Icon } from './common';

type Props = {
  text: AppText;
  recentScan: SavedScan | null;
  busy: boolean;
  onTakePhoto: () => void;
  onChooseFromLibrary: () => void;
  onRestore: () => void;
};

export function ScanHome({ text, recentScan, busy, onTakePhoto, onChooseFromLibrary, onRestore }: Props) {
  const recentImage = recentScan?.pages[0]?.imageUri;
  return (
    <>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>{text.intelligentScan.toLocaleUpperCase()}</Text>
        <Text style={styles.heroTitle}>
          {text.heroTitle}
          {'\n'}
          {/* Arabic has no italic, so the accent is only coloured there. */}
          <Text style={[styles.heroAccent, I18nManager.isRTL && styles.heroAccentUpright]}>{text.heroAccent}</Text>
        </Text>
        <Text style={styles.lede}>{text.description}</Text>
      </View>
      <View style={styles.buttonStack}>
        <TouchableOpacity style={styles.primaryButton} onPress={onTakePhoto} disabled={busy}>
          <Icon name="camera" color={colors.white} />
          <Text style={styles.primaryButtonText}>{text.scanAMenu}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryButton} onPress={onChooseFromLibrary} disabled={busy}>
          <Icon name="photos" color={colors.tealDark} />
          <Text style={styles.secondaryButtonText}>{text.chooseFromLibrary}</Text>
        </TouchableOpacity>
      </View>
      {recentScan ? (
        <TouchableOpacity style={styles.recentRow} onPress={onRestore} accessibilityRole="button">
          <View style={styles.recentThumb}>
            {recentImage ? (
              <Image source={{ uri: resolveScanImageUri(recentImage) }} style={styles.recentThumbImage} />
            ) : (
              <Icon name="image" color={colors.goldDark} />
            )}
          </View>
          <View style={styles.recentText}>
            <Text style={styles.recentTitle}>{text.recent}</Text>
            <Text style={styles.recentHint}>
              {recentScan.items.length} {text.scannedItems}
            </Text>
          </View>
          <Icon name="chevron" color={colors.muted} />
        </TouchableOpacity>
      ) : null}
      <View style={styles.homeSection}>
        <Text style={styles.sectionLabel}>{text.howItWorks.toLocaleUpperCase()}</Text>
        <HowItWorksPreview text={text} />
      </View>
    </>
  );
}
