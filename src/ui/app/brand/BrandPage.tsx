import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { brandSchema, type Brand, type BrandLibrary } from '@core/brand';
import type { VoxMotionApi } from '../../../preload/api';
import { BrandOverlay } from '../../components/BrandOverlay';
import { Input } from '../../components/Input';
import { Button } from '../../components/Button';
import './BrandPage.css';

function emptyBrand(): Brand {
  return {
    id: crypto.randomUUID(),
    name: '',
    contacts: [],
    callToAction: '',
    color: '#637e83',
    font: 'sans-serif',
    watermark: { opacity: 0.6, position: 'top-right' },
    opening: '',
    closing: '',
  };
}

export function BrandPage({ api }: { api: VoxMotionApi }) {
  const { t } = useTranslation();
  const [library, setLibrary] = useState<BrandLibrary>();
  const [draft, setDraft] = useState<Brand>(emptyBrand);
  const [primary, setPrimary] = useState(false);
  const [feedback, setFeedback] = useState<'saved' | 'invalid'>();
  const update = (patch: Partial<Brand>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setFeedback(undefined);
  };
  useEffect(() => {
    let active = true;
    void api.getBootstrap().then(
      ({ settings }) => {
        if (active) setLibrary(settings.brands ?? { profiles: [], defaultId: null });
      },
      () => {
        if (active) setFeedback('invalid');
      },
    );
    return () => {
      active = false;
    };
  }, [api]);
  async function upload(file: File | undefined, field: 'logo' | 'portrait') {
    if (!file) return;
    if (file.size > 510_000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFeedback('invalid');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => update({ [field]: String(reader.result) });
    reader.onerror = () => setFeedback('invalid');
    reader.readAsDataURL(file);
  }
  return (
    <section className="vm-page" data-testid="page-brand">
      <h1 className="vm-page__title">{t('nav.brand')}</h1>
      <div className="vm-brand">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!library) return;
            const result = brandSchema.safeParse(draft);
            if (!result.success) {
              setFeedback('invalid');
              return;
            }
            const profiles = [
              ...library.profiles.filter((profile) => profile.id !== draft.id),
              result.data,
            ];
            if (profiles.length > 30) {
              setFeedback('invalid');
              return;
            }
            const defaultId = primary
              ? draft.id
              : library.defaultId === draft.id
                ? null
                : library.defaultId;
            void api.updateSettings({ brands: { profiles, defaultId } }).then(
              (settings) => {
                setLibrary(settings.brands);
                setFeedback('saved');
              },
              () => setFeedback('invalid'),
            );
          }}
        >
          <select
            aria-label={t('brand.profile')}
            value={library?.profiles.some((brand) => brand.id === draft.id) ? draft.id : ''}
            onChange={(event) => {
              const brand = library?.profiles.find((profile) => profile.id === event.target.value);
              setDraft(brand ?? emptyBrand());
              setPrimary(!!brand && brand.id === library?.defaultId);
              setFeedback(undefined);
            }}
          >
            <option value="">{t('brand.new')}</option>
            {library?.profiles.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
          <Button
            type="button"
            onClick={() => {
              setDraft(emptyBrand());
              setPrimary(false);
              setFeedback(undefined);
            }}
          >
            {t('brand.new')}
          </Button>
          {(['name', 'opening', 'closing', 'callToAction'] as const).map((field) => (
            <Input
              key={field}
              label={t(`brand.${field}`)}
              required={field === 'name'}
              maxLength={160}
              value={draft[field]}
              onChange={(event) => update({ [field]: event.target.value })}
            />
          ))}
          {(['logo', 'portrait'] as const).map((field) => (
            <div key={field}>
              <Input
                type="file"
                label={t(`brand.${field}`)}
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => void upload(event.target.files?.[0], field)}
              />
              {draft[field] && (
                <Button type="button" onClick={() => update({ [field]: undefined })}>
                  {t('brand.remove')}
                </Button>
              )}
            </div>
          ))}
          <Input
            label={t('brand.color')}
            type="color"
            value={draft.color}
            onChange={(event) => update({ color: event.target.value })}
          />
          <label>
            {t('brand.font')}{' '}
            <select
              value={draft.font}
              onChange={(e) => update({ font: e.target.value as Brand['font'] })}
            >
              <option value="sans-serif">{t('brand.sans')}</option>
              <option value="serif">{t('brand.serif')}</option>
              <option value="monospace">{t('brand.mono')}</option>
            </select>
          </label>
          <fieldset>
            <legend>{t('brand.watermark')}</legend>
            <select
              aria-label={t('brand.position')}
              value={draft.watermark.position}
              onChange={(e) =>
                update({
                  watermark: {
                    ...draft.watermark,
                    position: e.target.value as Brand['watermark']['position'],
                  },
                })
              }
            >
              {(['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const).map(
                (position) => (
                  <option key={position} value={position}>
                    {t(`brand.${position}`)}
                  </option>
                ),
              )}
            </select>
            <Input
              type="range"
              label={t('brand.opacity')}
              min={0}
              max={1}
              step={0.05}
              value={draft.watermark.opacity}
              onChange={(e) =>
                update({ watermark: { ...draft.watermark, opacity: e.target.valueAsNumber } })
              }
            />
          </fieldset>
          <fieldset>
            <legend>{t('brand.contacts')}</legend>
            {draft.contacts.map((contact, index) => (
              <div className="vm-brand__contact" key={index}>
                {(['label', 'value'] as const).map((field) => (
                  <Input
                    key={field}
                    label={t(`brand.${field}`)}
                    maxLength={160}
                    value={contact[field]}
                    onChange={(event) =>
                      update({
                        contacts: draft.contacts.map((item, i) =>
                          i === index ? { ...item, [field]: event.target.value } : item,
                        ),
                      })
                    }
                  />
                ))}
                <Button
                  type="button"
                  onClick={() => update({ contacts: draft.contacts.filter((_, i) => i !== index) })}
                >
                  {t('brand.remove')}
                </Button>
              </div>
            ))}
            <Button
              type="button"
              disabled={draft.contacts.length >= 8}
              onClick={() => update({ contacts: [...draft.contacts, { label: '', value: '' }] })}
            >
              {t('brand.add')}
            </Button>
          </fieldset>
          <label>
            <input
              type="checkbox"
              checked={primary}
              onChange={(e) => setPrimary(e.target.checked)}
            />{' '}
            {t('brand.default')}
          </label>
          <Button type="submit" disabled={!library}>
            {t('brand.save')}
          </Button>
          {feedback && <p role="status">{t(`brand.${feedback}`)}</p>}
        </form>
        <div>
          <h2>{t('brand.preview')}</h2>
          <div className="vm-brand__preview">
            <BrandOverlay brand={draft} card="closing" />
          </div>
          <h2>{t('brand.watermark')}</h2>
          <div className="vm-brand__preview">
            <BrandOverlay brand={draft} />
          </div>
        </div>
      </div>
    </section>
  );
}
