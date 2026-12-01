import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import { memo, useCallback, useState } from 'react';
import { FlatList, Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { formatMenuPrice, translateMenuSection, type MenuItem } from '../menu-domain';
import type { ScanPage } from '../hooks/useScanSession';
import type { ShareLink } from '../hooks/useShareLink';
import { styles } from '../styles';
import { formatAppText, type AppText } from '@roamenu/shared-utils/app-text';
import { CardsViewIcon } from './common';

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
  const showImage = resultView === 'image' && firstPage !== null;

  return (
    <>
      {/* A virtualised list keeps long menus responsive; everything above the dishes is its header. */}
      <FlatList
        data={showImage ? [] : visibleItems}
        keyExtractor={(item) => item.id}
        extraData={selectedItemIds}
        contentContainerStyle={styles.content}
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
            <MenuItemCard
              item={item}
              text={text}
              currency={props.currency}
              sourceLanguage={props.sourceLanguage}
              selected={selectedItemIds.includes(item.id)}
              onToggle={toggleItem}
              speak={props.speak}
            />
          )
        }
        ListHeaderComponent={
          <View style={styles.resultsHeader}>
            <Text style={styles.title}>{text.yourMenu}</Text>
            <View style={styles.allergyNotice}>
              <Text style={styles.allergyNoticeText}>{text.allergyDisclaimer}</Text>
            </View>
            <ShareActions text={text} share={props.share} />
            {props.canAddPage ? (
              <View style={styles.pageActions}>
                <TouchableOpacity style={styles.addPageButton} onPress={props.onAddPage} disabled={props.busy}>
                  <Text style={styles.addPageButtonText}>{text.addAnotherPage}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {sections.length > 0 || selectedItemIds.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
                <TouchableOpacity
                  style={[styles.tab, selectedSection === pickedItemsTab && styles.selectedTab]}
                  onPress={() => chooseSection(pickedItemsTab)}
                >
                  <Text>
                    {text.selectedItems} ({selectedItemIds.length})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.tab, selectedSection === null && styles.selectedTab]}
                  onPress={() => chooseSection(null)}
                >
                  <Text>{text.allSections}</Text>
                </TouchableOpacity>
                {sections.map((section, index) => (
                  <TouchableOpacity
                    key={`${section}-${index}`}
                    style={[styles.tab, selectedSection === index && styles.selectedTab]}
                    onPress={() => chooseSection(index)}
                  >
                    <Text>{translateMenuSection(section, language)}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : null}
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
      {canViewOnImage ? (
        <View style={styles.fixedViewModeRow}>
          <TouchableOpacity
            style={[styles.viewModeButton, resultView === 'list' && styles.viewModeButtonSelected]}
            onPress={() => setResultView('list')}
            accessibilityRole="button"
            accessibilityLabel={text.viewList}
          >
            <CardsViewIcon mode="list" color={resultView === 'list' ? '#007C83' : '#8A989A'} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.viewModeButton, resultView === 'image' && styles.viewModeButtonSelected]}
            onPress={() => setResultView('image')}
            accessibilityRole="button"
            accessibilityLabel={text.viewImage}
          >
            <CardsViewIcon mode="image" color={resultView === 'image' ? '#F2B84B' : '#8A989A'} />
          </TouchableOpacity>
        </View>
      ) : null}
    </>
  );
}

function ShareActions({ text, share }: { text: AppText; share: ShareLink }) {
  const actions = [
    { label: text.copyMenuLink, onPress: share.copyLink },
    { label: text.shareOnWhatsApp, onPress: share.shareOnWhatsApp },
    { label: text.showQr, onPress: share.showQr },
  ];
  return (
    <View style={styles.shareRow}>
      {actions.map((action) => (
        <TouchableOpacity
          key={action.label}
          style={styles.shareButton}
          onPress={() => void action.onPress()}
          disabled={share.busy}
        >
          <Text style={styles.shareText}>{action.label}</Text>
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
    >
      <Text style={styles.speakerIcon}>🔊</Text>
    </TouchableOpacity>
  );
}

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
      <View style={styles.itemHeader}>
        <View style={styles.itemNames}>
          <Text style={styles.setMenuName}>{item.translatedName}</Text>
          {item.originalName !== item.translatedName ? (
            <View style={styles.originalRow}>
              <SpeakButton name={item.originalName} text={text} speak={speak} />
              <Text style={styles.originalName}>{item.originalName}</Text>
            </View>
          ) : null}
        </View>
        {item.priceMinor !== null && currency ? (
          <Text style={styles.setMenuPrice}>{formatMenuPrice(item.priceMinor, currency, sourceLanguage)}</Text>
        ) : null}
      </View>
      {item.description ? <Text style={styles.detail}>{item.description}</Text> : null}
    </View>
  );
});

type MenuItemCardProps = {
  item: MenuItem;
  text: AppText;
  currency: string;
  sourceLanguage: string;
  selected: boolean;
  onToggle: (itemId: string) => void;
  speak: (name: string) => void;
};

const MenuItemCard = memo(function MenuItemCard({
  item,
  text,
  currency,
  sourceLanguage,
  selected,
  onToggle,
  speak,
}: MenuItemCardProps) {
  return (
    <View style={[styles.itemCard, item.matchedPreferences.length > 0 && styles.warningCard]}>
      <TouchableOpacity
        style={[styles.itemSelectButton, selected && styles.itemSelectButtonSelected]}
        onPress={() => onToggle(item.id)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={selected ? text.deselectItem : text.selectItem}
      >
        <Text style={[styles.itemSelectText, selected && styles.itemSelectTextSelected]}>{selected ? '✓' : '+'}</Text>
      </TouchableOpacity>
      <View style={styles.itemHeader}>
        <View style={styles.itemNames}>
          <Text style={styles.itemName}>
            {item.number ? `${item.number}. ` : ''}
            {item.translatedName}
          </Text>
          <View style={styles.originalRow}>
            <SpeakButton name={item.originalName} text={text} speak={speak} />
            <Text style={styles.originalName}>{item.originalName}</Text>
          </View>
        </View>
        {item.priceMinor !== null && currency ? (
          <Text style={styles.price}>{formatMenuPrice(item.priceMinor, currency, sourceLanguage)}</Text>
        ) : null}
      </View>
      {item.pronunciation ? (
        <Text style={styles.detail}>
          {text.sayIt} {item.pronunciation}
        </Text>
      ) : null}
      <Text style={styles.detail}>{item.description}</Text>
      {item.allergens.length > 0 ? (
        <Text style={styles.detail}>
          {text.allergens} {item.allergens.join(', ')}
        </Text>
      ) : null}
      {item.matchedPreferences.length > 0 ? (
        <Text style={styles.warning}>
          {text.matches} {item.matchedPreferences.join(', ')}
        </Text>
      ) : null}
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
