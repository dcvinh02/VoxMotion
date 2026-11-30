import type { Brand } from '../../core/brand';

export function BrandOverlay({ brand, card }: { brand: Brand; card?: 'opening' | 'closing' }) {
  const [vertical, horizontal] = brand.watermark.position.split('-');
  const corner = { [vertical!]: '5%', [horizontal!]: '5%' };
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        fontFamily: brand.font,
        containerType: 'inline-size',
      }}
    >
      {card && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: '#171b1d',
            color: '#fff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: '2cqw',
            padding: '12%',
            overflowWrap: 'anywhere',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '3cqw',
              fontSize: '4cqw',
              borderInlineStart: `1cqw solid ${brand.color}`,
              paddingInlineStart: '3cqw',
            }}
          >
            {(brand.portrait || brand.logo) && (
              <img
                alt=""
                src={brand.portrait || brand.logo}
                style={{ width: '12cqw', height: '12cqw', objectFit: 'contain' }}
              />
            )}
            {brand.name}
          </div>
          <strong style={{ fontSize: '6cqw' }}>{brand[card]}</strong>
          {card === 'closing' && (
            <div style={{ fontSize: '2.7cqw' }}>
              {brand.callToAction && <p>{brand.callToAction}</p>}
              {brand.contacts
                .filter((contact) => contact.value)
                .map((contact, index) => (
                  <div key={index}>
                    {[contact.label, contact.value].filter(Boolean).join(' · ')}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
      {brand.watermark.opacity > 0 && (
        <div
          style={{
            position: 'absolute',
            ...corner,
            opacity: brand.watermark.opacity,
            color: '#fff',
            background: '#171b1d',
            borderBottom: `0.4cqw solid ${brand.color}`,
            padding: '0.6cqw 1cqw',
            fontSize: '2cqw',
            maxWidth: '34%',
            overflowWrap: 'anywhere',
          }}
        >
          {brand.logo ? (
            <img
              src={brand.logo}
              alt={brand.name}
              style={{ display: 'block', maxWidth: '10cqw', maxHeight: '7cqw' }}
            />
          ) : (
            brand.name
          )}
        </div>
      )}
    </div>
  );
}
