import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import { dishImageSearchUrl, dishPhotoQuery } from '@roamenu/contracts';
import * as WebBrowser from 'expo-web-browser';
import { memo, useCallback, useState } from 'react';
import { Alert, FlatList, Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { AsyncStorage, storageKeys } from '../config';
import { formatMenuPrice, translateMenuSection, type MenuItem } from '../menu-domain';
import type { ScanPage } from '../hooks/useScanSession';
import type { ShareLink } from '../hooks/useShareLink';
import { colors, styles } from '../styles';
import { formatAppText, type AppText } from '@roamenu/shared-utils/app-text';
import { Icon, type IconName } from './common';

// selectedSection: null shows every section, -1 shows the dishes the user picked, otherwise a section index.
const pickedItemsTab = -1;

type ResultView = 'list' | 'image';

type Props = {
  text: AppText;
  language: SharedLanguage;
  items: MenuItem[];
  sections: string[];
  currency: string;
  sourceLanguage: string;
  pages: ScanPage[];
  canAddPage: boolean;
  busy: boolean;
  share: ShareLink;
  speak: (name: string) => void;
  onAddPage: () => void;
};

export function MenuResults(props: Props) {
  const { text, language, items, sections, pages } = props;
  const [selectedSection, setSelectedSection] = useState<number | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [resultView, setResultView] = useState<ResultView>('list');
  const [imageZoom, setImageZoom] = useState(1);

  const selectedItems = items.filter((item) => selectedItemIds.includes(item.id));
  const visibleItems =
    selectedSection === pickedItemsTab
      ? []
      : selectedSection === null
        ? items
        : items.filter((item) => item.section === selectedSection);
  const dishCount = items.filter((item) => !item.isSetMenu).length;
  const canViewOnImage = pages.some((page) => page.items.some((item) => item.bounds));
  const firstPage = pages[0] ?? null;

  const chooseSection = (section: number | null) => {
    setSelectedSection(section);
    setResultView('list');
  };
  const toggleItem = useCallback(
    (itemId: string) =>
      setSelectedItemIds((current) =>
        current.includes(itemId) ? current.filter((id) => id !== itemId) : [...current, itemId],
      ),
    [],
  );
  // Photos open as a Google Images search in the in-app browser. The link is built here; the AI only
  // suggests the search words. The first time, a notice explains that they are only examples of the dish.
  const showPhotos = useCallback(
    (item: MenuItem) => {
      const url = dishImageSearchUrl(dishPhotoQuery(item, sections), language);
      const open = () => void WebBrowser.openBrowserAsync(url).catch(() => undefined);
      void AsyncStorage.getItem(storageKeys.photosNoticeSeen)
        .catch(() => null)
        .then((seen) => {
          if (seen) return open();
          Alert.alert(text.photosNoticeTitle, text.photosNoticeMessage, [
            { text: text.cancel, style: 'cancel' },
            {
              text: text.showPhotos,
              onPress: () => {
                void AsyncStorage.setItem(storageKeys.photosNoticeSeen, '1').catch(() => undefined);
                open();
              },
            },
          ]);
        });
    },
    [language, sections, text],
  );
  const showImage = resultView === 'image' && firstPage !== null;
  const tabs: { key: string; label: string; section: number | null; count?: number }[] = [
    { key: 'all', label: text.allSections, section: null },
    ...sections.map((section, index) => ({
      key: `${section}-${index}`,
      label: translateMenuSection(section, language),
      section: index,
    })),
    { key: 'picked', label: text.selectedItems, section: pickedItemsTab, count: selectedItemIds.length },
  ];

  return (
    <>
      {/* A virtualised list keeps long menus responsive; everything above the dishes is its header. */}
      <FlatList
        data={showImage ? [] : visibleItems}
        keyExtractor={(item) => item.id}
        extraData={selectedItemIds}
        contentContainerStyle={styles.resultsContent}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={8}
        windowSize={7}
        renderItem={({ item }) =>
          item.isSetMenu ? (
            <SetMenuCard
              item={item}
              text={text}
              currency={props.currency}
              sourceLanguage={props.sourceLanguage}
              speak={props.speak}
            />
          ) : (
            <MenuItemRow
              item={item}
              text={text}
              currency={props.currency}
              sourceLanguage={props.sourceLanguage}
              selected={selectedItemIds.includes(item.id)}
              onToggle={toggleItem}
              speak={props.speak}
              showPhotos={showPhotos}
            />
          )
        }
        ListHeaderComponent={
          <View>
            <View style={styles.resultsHeader}>
              <Text style={styles.screenTitle}>{text.yourMenu}</Text>
              <Text style={styles.screenMeta}>
                {dishCount} {text.scannedItems}
              </Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.tabBar}
              contentContainerStyle={styles.tabs}
            >
              {tabs.map((tab) => {
                const active = selectedSection === tab.section;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={[styles.tab, active && styles.tabActive]}
                    onPress={() => chooseSection(tab.section)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
                    {tab.count ? <Text style={styles.tabCount}>{tab.count}</Text> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <View style={styles.allergyNotice}>
              <Text style={styles.allergyNoticeText}>{text.allergyDisclaimer}</Text>
            </View>
            {selectedSection === pickedItemsTab ? (
              <View style={styles.selectedItemsPanel}>
                {selectedItems.map((item) => (
                  <PickedItemCard key={item.id} item={item} text={text} speak={props.speak} />
                ))}
              </View>
            ) : null}
            {showImage && firstPage ? (
              <View style={[styles.menuImageFrame, { aspectRatio: firstPage.imageAspectRatio }]}>
                <View style={[styles.menuImageCanvas, { transform: [{ scale: imageZoom }] }]}>
                  <Image source={{ uri: firstPage.imageUri }} style={styles.menuImage} resizeMode="contain" />
                  {items.some((item) => item.bounds) ? (
                    <ItemLabels items={visibleItems} showNumbers={false} />
                  ) : (
                    <Text style={styles.imageNotice}>{text.imageLocationsUnavailable}</Text>
                  )}
                </View>
                <ZoomControls text={text} zoom={imageZoom} onChange={setImageZoom} />
              </View>
            ) : null}
          </View>
        }
      />
      {resultView === 'image' && pages.length > 1 ? (
        <ScanPagesImageView text={text} pages={pages} zoom={imageZoom} onZoomChange={setImageZoom} />
      ) : null}
      <ActionDock
        actions={[
          { icon: 'share', label: text.share, onPress: () => void props.share.shareLink(), disabled: props.share.busy },
          { icon: 'qr', label: text.showQr, onPress: () => void props.share.showQr(), disabled: props.share.busy },
          ...(props.canAddPage
            ? [{ icon: 'plus' as const, label: text.addPage, onPress: props.onAddPage, disabled: props.busy }]
            : []),
          ...(canViewOnImage
            ? [
                resultView === 'list'
                  ? { icon: 'image' as const, label: text.viewImage, onPress: () => setResultView('image') }
                  : { icon: 'list' as const, label: text.viewList, onPress: () => setResultView('list') },
              ]
            : []),
        ]}
      />
    </>
  );
}

type DockAction = { icon: IconName; label: string; onPress: () => void; disabled?: boolean };

/** The menu's actions, in a dark bar floating above the list. */
function ActionDock({ actions }: { actions: DockAction[] }) {
  return (
    <View style={styles.dock}>
      {actions.map((action) => (
        <TouchableOpacity
          key={action.label}
          style={styles.dockAction}
          onPress={action.onPress}
          disabled={action.disabled}
          accessibilityRole="button"
        >
          <Icon name={action.icon} color={colors.white} />
          <Text style={styles.dockLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {action.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function SpeakButton({ name, text, speak }: { name: string; text: AppText; speak: (name: string) => void }) {
  return (
    <TouchableOpacity
      style={styles.speakerButton}
      onPress={() => speak(name)}
      accessibilityRole="button"
      accessibilityLabel={formatAppText(text.speak, { name })}
      hitSlop={8}
    >
      <Icon name="speaker" size={20} color={colors.teal} />
    </TouchableOpacity>
  );
}

/** A picked dish, large enough to show to the waiter. */
function PickedItemCard({ item, text, speak }: { item: MenuItem; text: AppText; speak: (name: string) => void }) {
  return (
    <View style={styles.selectedItemCard}>
      <View style={styles.selectedOriginalRow}>
        <Text style={styles.selectedOriginalName}>{item.originalName}</Text>
        <SpeakButton name={item.originalName} text={text} speak={speak} />
      </View>
      <Text style={styles.selectedTranslatedName}>{item.translatedName}</Text>
      {item.pronunciation ? (
        <Text style={styles.selectedPronunciation}>
          {text.sayIt} {item.pronunciation}
        </Text>
      ) : null}
    </View>
  );
}

type SetMenuCardProps = {
  item: MenuItem;
  text: AppText;
  currency: string;
  sourceLanguage: string;
  speak: (name: string) => void;
};

/** A set menu's name, price and what it includes, above its dishes. Dishes are picked, not the set. */
const SetMenuCard = memo(function SetMenuCard({ item, text, currency, sourceLanguage, speak }: SetMenuCardProps) {
  return (
    <View style={styles.setMenuCard} accessibilityRole="header">
      <View style={styles.dishTop}>
        <Text style={styles.setMenuName}>{item.translatedName}</Text>
        {item.priceMinor !== null && currency ? (
          <Text style={styles.setMenuPrice}>{formatMenuPrice(item.priceMinor, currency, sourceLanguage)}</Text>
        ) : null}
      </View>
      {item.originalName !== item.translatedName ? (
        <View style={styles.originalRow}>
          <SpeakButton name={item.originalName} text={text} speak={speak} />
          <Text style={styles.originalName}>{item.originalName}</Text>
        </View>
      ) : null}
      {item.description ? <Text style={styles.dishDescription}>{item.description}</Text> : null}
    </View>
  );
});

type MenuItemRowProps = {
  item: MenuItem;
  text: AppText;
  currency: string;
  sourceLanguage: string;
  selected: boolean;
  onToggle: (itemId: string) => void;
  speak: (name: string) => void;
  showPhotos: (item: MenuItem) => void;
};

const MenuItemRow = memo(function MenuItemRow({
  item,
  text,
  currency,
  sourceLanguage,
  selected,
  onToggle,
  speak,
  showPhotos,
}: MenuItemRowProps) {
  const warning = item.matchedPreferences.length > 0;
  return (
    <View style={[styles.dishRow, warning && styles.dishRowWarning]}>
      <View style={styles.dishBody}>
        <View style={styles.dishNameRow}>
          <Text style={[styles.dishName, styles.dishNameShrink]}>
            {item.number ? <Text style={styles.dishNumber}>{item.number} </Text> : null}
            {item.translatedName}
          </Text>
          {/* Dishes the menu already pictures need no photo search. */}
          {item.hasPhoto ? null : (
            <TouchableOpacity
              style={styles.speakerButton}
              onPress={() => showPhotos(item)}
              accessibilityRole="link"
              accessibilityLabel={`${text.photos}: ${item.originalName}`}
              hitSlop={8}
            >
              <Icon name="dishSearch" size={20} color={colors.teal} />
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.originalRow}>
          <SpeakButton name={item.originalName} text={text} speak={speak} />
          <Text style={styles.originalName}>
            {item.originalName}
            {item.pronunciation ? <Text style={styles.pronunciation}> · {item.pronunciation}</Text> : null}
          </Text>
        </View>
        {item.description ? <Text style={styles.dishDescription}>{item.description}</Text> : null}
        {warning ? (
          <Text style={styles.warning}>
            {text.matches} {item.matchedPreferences.join(', ')}
          </Text>
        ) : null}
        {item.allergens.length > 0 ? (
          <View style={styles.chips}>
            <Text style={styles.chipLabel}>{text.allergens}</Text>
            {item.allergens.map((allergen, index) => (
              <Text key={index} style={styles.chip}>
                {allergen}
              </Text>
            ))}
          </View>
        ) : null}
      </View>
      <View style={styles.dishSide}>
        {item.priceMinor !== null && currency ? (
          <Text style={styles.price}>{formatMenuPrice(item.priceMinor, currency, sourceLanguage)}</Text>
        ) : (
          <View />
        )}
        <TouchableOpacity
          style={[styles.pickButton, selected && styles.pickButtonSelected]}
          onPress={() => onToggle(item.id)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: selected }}
          accessibilityLabel={selected ? text.deselectItem : text.selectItem}
          hitSlop={8}
        >
          <Icon name={selected ? 'check' : 'plus'} size={18} color={selected ? colors.white : colors.teal} />
        </TouchableOpacity>
      </View>
    </View>
  );
});

function ItemLabels({ items, showNumbers }: { items: MenuItem[]; showNumbers: boolean }) {
  return items.map((item) =>
    item.bounds ? (
      <View
        key={item.id}
        style={[
          styles.menuImageLabel,
          {
            left: `${item.bounds.x * 100}%`,
            top: `${item.bounds.y * 100}%`,
            width: `${item.bounds.width * 100}%`,
            height: `${item.bounds.height * 100}%`,
          },
        ]}
      >
        <Text style={styles.menuImageLabelText}>
          {showNumbers && item.number ? `${item.number} ` : ''}
          {item.translatedName}
        </Text>
      </View>
    ) : null,
  );
}

type ZoomControlsProps = { text: AppText; zoom: number; onChange: (update: (zoom: number) => number) => void };

function ZoomControls({ text, zoom, onChange }: ZoomControlsProps) {
  return (
    <View style={styles.imageZoomControls}>
      <TouchableOpacity
        style={styles.imageZoomButton}
        onPress={() => onChange((value) => Math.max(1, value - 0.5))}
        accessibilityRole="button"
        accessibilityLabel={text.zoomOut}
      >
        <Text style={styles.imageZoomButtonText}>−</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.imageZoomReset}
        onPress={() => onChange(() => 1)}
        accessibilityRole="button"
        accessibilityLabel={text.resetZoom}
      >
        <Text style={styles.imageZoomResetText}>{Math.round(zoom * 100)}%</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.imageZoomButton}
        onPress={() => onChange((value) => Math.min(3, value + 0.5))}
        accessibilityRole="button"
        accessibilityLabel={text.zoomIn}
      >
        <Text style={styles.imageZoomButtonText}>+</Text>
      </TouchableOpacity>
    </View>
  );
}

type ScanPagesImageViewProps = {
  text: AppText;
  pages: ScanPage[];
  zoom: number;
  onZoomChange: (update: (zoom: number) => number) => void;
};

function ScanPagesImageView({ text, pages, zoom, onZoomChange }: ScanPagesImageViewProps) {
  return (
    <View style={styles.multiPageImageViewer}>
      <ScrollView contentContainerStyle={styles.multiPageImageContent} showsVerticalScrollIndicator>
        <Text style={styles.multiPageImageTitle}>{text.menuPages}</Text>
        {pages.map((page, index) => (
          <View key={`${page.imageUri}-${index}`} style={styles.scanPageBlock}>
            <Text style={styles.scanPageLabel}>
              {formatAppText(text.pageOf, { page: index + 1, total: pages.length })}
            </Text>
            <View style={[styles.menuImageFrame, { aspectRatio: page.imageAspectRatio }]}>
              <View style={[styles.menuImageCanvas, { transform: [{ scale: zoom }] }]}>
                <Image source={{ uri: page.imageUri }} style={styles.menuImage} resizeMode="contain" />
                {page.items.some((item) => item.bounds) ? (
                  <ItemLabels items={page.items} showNumbers />
                ) : (
                  <Text style={styles.imageNotice}>{text.pageLocationsUnavailable}</Text>
                )}
              </View>
            </View>
          </View>
        ))}
      </ScrollView>
      <ZoomControls text={text} zoom={zoom} onChange={onZoomChange} />
    </View>
  );
}
