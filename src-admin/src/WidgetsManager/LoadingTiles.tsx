import React from 'react';
import { Box, Skeleton } from '@mui/material';

/** Widths of the tiles in columns; about what a page of a home looks like */
const TILES = [2, 1, 1, 1, 1, 2, 1, 1, 2, 1, 1, 1];

/** Stands in for the page while the devices are loaded, so it does not jump when they arrive */
export default function LoadingTiles(): React.JSX.Element {
    return (
        <Box
            role="progressbar"
            sx={{
                height: '100%',
                overflow: 'hidden',
                p: 1.5,
                boxSizing: 'border-box',
                backgroundColor: 'background.default',
                '@media (prefers-reduced-motion: reduce)': { '& .MuiSkeleton-root': { animation: 'none' } },
            }}
        >
            <Skeleton
                variant="text"
                width={180}
                sx={{ fontSize: '1.5rem', mb: 1.5 }}
            />
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))',
                    gap: 1.5,
                }}
            >
                {TILES.map((columns, i) => (
                    <Skeleton
                        key={i}
                        variant="rounded"
                        sx={{
                            gridColumn: `span ${columns}`,
                            height: 'auto',
                            aspectRatio: String(columns),
                            borderRadius: 3,
                            // One after the other, so the light runs across the page
                            animationDelay: `${i * 80}ms`,
                        }}
                    />
                ))}
            </Box>
        </Box>
    );
}
