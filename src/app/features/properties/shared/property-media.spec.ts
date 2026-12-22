import { PropertyCardMedia } from '../property.service';
import { isScanned, matterportThumb, photoPaths, tourEmbed } from './property-media';

const foto = (storage_path: string, sort_order: number): PropertyCardMedia => ({
  media_type: 'photo',
  storage_path,
  sort_order,
  embed_url: null,
});
const recorrido = (embed_url: string): PropertyCardMedia => ({
  media_type: 'tour_3d',
  storage_path: null,
  sort_order: 0,
  embed_url,
});

describe('property-media', () => {
  it('photoPaths: las fotos en orden de galería, sin recorridos', () => {
    const media = [foto('b.jpg', 2), recorrido('https://kuula.co/share/x'), foto('a.jpg', 0)];
    expect(photoPaths({ property_media: media })).toEqual(['a.jpg', 'b.jpg']);
  });

  it('tourEmbed: el primer recorrido de un sitio permitido', () => {
    const media = [recorrido('javascript://matterport.com/%0aalert(1)'), recorrido('https://kuula.co/share/x')];
    expect(tourEmbed({ property_media: media })).toBe('https://kuula.co/share/x');
  });

  it('isScanned: un recorrido no permitido no cuenta como escaneo', () => {
    expect(isScanned({ property_media: [recorrido('https://evil.example/tour')], property_dimensions: [] })).toBeFalse();
    expect(isScanned({ property_media: [recorrido('https://poly.cam/capture/x')], property_dimensions: [] })).toBeTrue();
    expect(isScanned({ property_media: [], property_dimensions: [{ id: 'd1' }] })).toBeTrue();
  });

  it('matterportThumb: la miniatura del modelo, con el id codificado', () => {
    expect(matterportThumb('https://my.matterport.com/show/?m=abc123')).toBe(
      'https://my.matterport.com/api/v1/player/models/abc123/thumb?width=720&dimensions=1x1',
    );
    expect(matterportThumb('https://my.matterport.com/show/?m=../../x')).toContain('/models/..%2F..%2Fx/thumb');
    expect(matterportThumb('https://kuula.co/share/x')).toBeNull();
  });
});
