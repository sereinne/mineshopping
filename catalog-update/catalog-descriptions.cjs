function preserveDescriptions(items, previousItems) {
  const byId = new Map(previousItems.map(item => [item.id, item]));
  return items.map(item => {
    const previous = byId.get(item.id);
    if (previous?.url !== item.url) return item;
    if (item.descriptionJa && previous.descriptionJa && item.descriptionJa !== previous.descriptionJa) {
      return item;
    }
    const { descriptionJa, descriptionZh, descriptionStatus, descriptionCheckedOn } = previous;
    return { descriptionJa, descriptionZh, descriptionStatus, descriptionCheckedOn, ...item };
  });
}

module.exports = { preserveDescriptions };
