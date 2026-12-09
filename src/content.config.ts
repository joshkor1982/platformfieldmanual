import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

export const collections = {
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
