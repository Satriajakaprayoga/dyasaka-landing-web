'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { PickerProduct } from '@/components/admin/ProductPicker';
import BookingForm from '@/components/admin/BookingForm';
import { BackLink, Breadcrumbs } from '@/components/admin/ui';

export default function NewBookingPage() {
  const [products, setProducts] = useState<PickerProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('products')
      .select('*, product_images(image_url, sort_order), categories(name)')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => {
        setProducts((data ?? []) as PickerProduct[]);
        setProductsLoading(false);
      });
  }, []);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6">
        <div className="flex items-center justify-between gap-4">
          <Breadcrumbs
            items={[
              { label: 'Dashboard', href: '/admin' },
              { label: 'Booking', href: '/admin/bookings' },
              { label: 'Tambah Booking' },
            ]}
          />
          <BackLink href="/admin/bookings" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold text-foreground">
          Tambah Booking
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Catat booking baru dari percakapan WhatsApp
        </p>
      </div>

      <BookingForm products={products} productsLoading={productsLoading} />
    </div>
  );
}
