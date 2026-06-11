interface PortalImageCarouselProps {
  imageUrls: string[];
  onAdd: (file: File) => void | Promise<void>;
  onRemove: (i: number) => void | Promise<void>;
  max?: number;
}

export function PortalImageCarousel({ imageUrls, onAdd, onRemove, max = 6 }: PortalImageCarouselProps) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 82px)', gap: 8 }}>
      {imageUrls.map((u, i) => (
        <div
          key={i}
          style={{
            position: 'relative',
            width: 82,
            height: 60,
            borderRadius: 4,
            overflow: 'hidden',
            border: '1px solid var(--color-border)',
          }}
        >
          <img src={u} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          <button
            type="button"
            onClick={() => onRemove(i)}
            style={{
              position: 'absolute',
              top: 2,
              right: 2,
              width: 20,
              height: 20,
              borderRadius: 10,
              background: 'var(--color-danger)',
              color: '#fff',
              border: 'none',
              cursor: 'pointer',
              fontSize: 11,
            }}
          >
            ×
          </button>
        </div>
      ))}
      {imageUrls.length < max && (
        <label
          style={{
            width: 82,
            height: 60,
            border: '2px dashed var(--color-border)',
            borderRadius: 4,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onAdd(f);
              e.target.value = '';
            }}
          />
          <i className="pi pi-plus" style={{ color: 'var(--color-muted)' }} />
        </label>
      )}
    </div>
  );
}
