ALTER TABLE research_board_items
ADD COLUMN resource_kind TEXT NOT NULL DEFAULT ''
CHECK(resource_kind IN ('', 'link', 'file'));

ALTER TABLE research_board_items
ADD COLUMN resource_uri TEXT NOT NULL DEFAULT '';
