ALTER TABLE research_board_items
ADD COLUMN parent_item_id TEXT REFERENCES research_board_items(id) ON DELETE CASCADE;

ALTER TABLE research_board_items
ADD COLUMN layout_mode TEXT NOT NULL DEFAULT 'free'
CHECK(layout_mode IN ('free', 'docked'));

ALTER TABLE research_board_items
ADD COLUMN dock_order INTEGER NOT NULL DEFAULT 0;

ALTER TABLE research_board_item_sources
ADD COLUMN source_kind TEXT NOT NULL DEFAULT '';

UPDATE research_board_item_sources
SET source_kind = CASE source_type
  WHEN 'knowledge' THEN COALESCE(
    (SELECT entry_type FROM knowledge_entries WHERE id = source_id),
    'reference_idea'
  )
  WHEN 'paper_note' THEN 'paper_note'
  ELSE ''
END;

-- Older boards stored delivered content inside the paper card. Split every
-- delivered source into its own docked child card without changing the source.
INSERT INTO research_board_items(
  id, board_id, item_type, ref_id, asset_id, resource_kind, resource_uri,
  title, body_md, x, y, width, height, z_index,
  parent_item_id, layout_mode, dock_order, created_at, updated_at
)
SELECT
  'source-card-' || source.id,
  source.board_id,
  'text',
  NULL,
  NULL,
  '',
  '',
  source.snapshot_title,
  '',
  parent.x,
  parent.y + parent.height + 16 + source.sort_order * 132,
  parent.width,
  116,
  parent.z_index + source.sort_order + 1,
  parent.id,
  'docked',
  source.sort_order,
  source.created_at,
  source.updated_at
FROM research_board_item_sources source
JOIN research_board_items parent ON parent.id = source.board_item_id
WHERE parent.item_type = 'paper';

UPDATE research_board_item_sources
SET board_item_id = 'source-card-' || id
WHERE EXISTS(
  SELECT 1 FROM research_board_items child
  WHERE child.id = 'source-card-' || research_board_item_sources.id
);

-- Content that was already a free text card keeps its position, but gains a
-- structural parent whenever the corresponding paper is present on the board.
UPDATE research_board_items
SET parent_item_id = (
      SELECT paper_item.id
      FROM research_board_item_sources source
      JOIN research_board_items paper_item
        ON paper_item.board_id = source.board_id
       AND paper_item.item_type = 'paper'
       AND paper_item.ref_id = CASE source.source_type
         WHEN 'knowledge' THEN (SELECT paper_id FROM knowledge_entries WHERE id = source.source_id)
         WHEN 'paper_note' THEN (SELECT paper_id FROM notes WHERE id = source.source_id)
       END
      WHERE source.board_item_id = research_board_items.id
      LIMIT 1
    ),
    layout_mode = 'free'
WHERE parent_item_id IS NULL
  AND EXISTS(
    SELECT 1 FROM research_board_item_sources source
    WHERE source.board_item_id = research_board_items.id
  );

CREATE INDEX idx_research_board_items_parent
ON research_board_items(parent_item_id, layout_mode, dock_order);
