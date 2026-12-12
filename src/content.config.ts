import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { docsLoader, i18nLoader } from '@astrojs/starlight/loaders';
import { docsSchema, i18nSchema } from '@astrojs/starlight/schema';

export const collections = {
  // Interface labels in Title Case, matching the rest of the site.
  i18n: defineCollection({ loader: i18nLoader(), schema: i18nSchema() }),
  docs: defineCollection({
    loader: docsLoader(),
    schema: docsSchema({
      extend: z.object({
        // Publication date for blog posts. Other pages leave it unset.
        date: z.coerce.date().optional(),
        maturity: z.enum(['outline', 'in-progress']).optional(),
      }),
    }),
  }),
};
